---
type: Development Guide
title: "backup"
status: draft
tags: [engineering, security, database, deployment]
---

# Backup production (runbook)

Thiết kế: [offsite-backup](../changes/offsite-backup/design.md). Hai workflow:
`.github/workflows/backup.yml` (02:00 giờ VN mỗi đêm) và
`.github/workflows/backup-restore-drill.yml` (03:00 giờ VN ngày 2 mỗi tháng, cần duyệt).

**Repo là public.** Không bao giờ thêm bước in nội dung dump, `manifest.json`, số dòng hay số tiền
vào log; không upload artifact. Test `tests/scripts/backup-workflows.test.ts` khoá các tính chất
này.

## 1. Dựng lần đầu (chủ dự án)

1. **Bật 2FA hoặc passkey** cho tài khoản GitHub sở hữu repo.
2. **Tạo khoá `age`** (cần `age` ≥ 1.3; Homebrew cài 1.4) trên máy mình:
   `age-keygen -o zeno-backup.key`. Mặc định là khoá hậu lượng tử: dòng `# public key: age1pq1...`
   là public key, dòng `AGE-SECRET-KEY-PQ-1...` là private key. Workflow tự cài `age` v1.4.0 có
   kiểm tra checksum vì Ubuntu chỉ có 1.1. Cất `zeno-backup.key` vào password manager và một bản offline; xoá file trên
   đĩa. Dán public key (một dòng `age1pq1...`) thay toàn bộ nội dung
   `ops/backup/age-recipient.txt`, commit qua PR.
3. **Backblaze B2** (tài khoản vùng US East):
   - **Buckets → Create a Bucket:** tên `zeno-house-backup`, Files **Private**, Default
     Encryption **Enable**, **Object Lock: Enable** (chỉ bật được lúc tạo). Sau khi tạo: Object
     Lock → Default Retention Policy **Governance**, **14 days**.
   - **Lifecycle Settings → Use custom lifecycle rules**, ba dòng (file name prefix / days till
     hide / days till delete): `daily/` 14 / 1, `weekly/` 56 / 1, `monthly/` 186 / 1.
   - **Application Keys → Add a New Application Key**, hai lần, đều *Allow access to Bucket(s)*
     `zeno-house-backup`: key `zeno-backup-write` (**Read and Write**) và `zeno-backup-read`
     (**Read Only**). B2 chỉ hiện `applicationKey` một lần.
4. **Supabase:**
   - Chuỗi kết nối: Project Settings → Database → Connection string → **Session pooler**
     (cổng 5432).
   - Storage S3: Project Settings → Storage → S3 Connection: lấy endpoint, region, tạo access key.
5. **GitHub → Settings → Secrets and variables → Actions → Repository secrets:**

   | Secret | Giá trị |
   | --- | --- |
   | `SUPABASE_DB_URL` | chuỗi session pooler |
   | `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION` | từ mục 4 |
   | `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY` | access key Storage |
   | `B2_BUCKET` | `zeno-house-backup` |
   | `B2_KEY_ID`, `B2_APPLICATION_KEY` | key `zeno-backup-write` |

6. **GitHub → Settings → Environments → New environment `restore-drill`:**
   - Required reviewers: chủ dự án.
   - Deployment branches and tags: **Selected branches** → `main`, `develop`.
   - Environment secrets: `AGE_SECRET_KEY` (dòng `AGE-SECRET-KEY-PQ-1...` trong file khoá),
     `B2_BUCKET`, `B2_READ_KEY_ID`, `B2_READ_APPLICATION_KEY` (key `zeno-backup-read`).

## 2. Chạy và kiểm tra

- Chạy tay: Actions → **Backup** → Run workflow (nhánh `develop` hoặc `main`). Kỳ vọng job xanh, B2
  có `daily/zeno-backup-YYYYMMDD.tar.zst.age` và `.sha256`.
- Tập khôi phục: Actions → **Backup restore drill** → Run workflow, duyệt environment. Kỳ vọng mọi
  dòng `PASS`, có `counts.auth.users` và `counts.auth.identities`, thời gian dưới 240 phút.
- **Drill FAIL vì lệch phiên bản GoTrue:** stack tạm dùng GoTrue đi kèm Supabase CLI đã ghim trong
  workflow. Nếu production có bảng `auth` mà bản local chưa có, bước Restore lỗi hoặc dòng
  `counts.auth.<bảng>` FAIL. Cách xử lý: nâng `version` của `supabase/setup-cli` trong
  `backup-restore-drill.yml` lên bản mới rồi chạy lại; không nới điều kiện so sánh.
  `auth.schema_migrations` đã được bỏ khỏi manifest vì mỗi phiên bản GoTrue tự ghi bảng này.
- **Ba điều đã gặp ở lần tập đầu (18/12/2026), đã sửa trong workflow:** `runner.temp` không dùng được
  trong `env` cấp job; runner chỉ có `postgresql-client-16` nên phải thêm apt.postgresql.org; trên
  stack tạm, bước nạp phải chạy bằng `supabase_admin` vì `postgres` không sửa được role hệ thống
  (lỗi `42501` ở `roles.sql`). Secret `B2_BUCKET` của environment phải đúng tên bucket mà key đọc
  được phép dùng, nếu không B2 báo `you must use bucket ... with this application key`.
- **Log khi lỗi kết nối** có thể hiện project ref và host pooler (GitHub chỉ che nguyên chuỗi secret).
  Hai giá trị này không phải bí mật; mật khẩu vẫn bị che.
- Ghi mỗi lần tập vào [verification](../changes/offsite-backup/verification.md).
- Job báo `table missing from dump: <bảng>`: production có bảng mà bản dump không chứa (thường do
  quyền của vai trò dump hoặc bảng mới). Archive vẫn được mã hóa và tải lên (manifest có trường `incomplete`), rồi bước cuối `Fail if the backup is incomplete` làm job đỏ. Drill luôn báo `incomplete.<mục> FAIL` cho archive đã gắn cờ này, kể cả khi bucket chép thiếu (drill so archive với chính nó); không khôi phục từ archive đó và không coi là đã kiểm chứng. Xem lại dump rồi chạy lại job.
- Job báo `bucket copied short: <bucket>`: số file hoặc số byte chép được ít hơn production (so với
  lần đếm lại sau khi chép, nên upload/xóa trong lúc chép không gây lỗi). Chạy lại job; nếu vẫn lỗi,
  kiểm tra khóa S3 và quyền đọc bucket đó.
- **Drill báo CHANGED:** dòng `<khóa> CHANGED` nghĩa là production đã đổi giá trị đó giữa lần đọc
  manifest trước và sau khi dump (backup chạy lúc 02:00 nhưng vẫn có thể có ghi). Dump vẫn nhất quán
  vì chạy trong một snapshot; chỉ so sánh nội dung của khóa đó không còn ý nghĩa. Chạy drill trên
  archive của đêm khác; nếu hai đêm liền đều có `CHANGED` cùng khóa thì điều tra nguồn ghi đó.
  Kiểm tra digest chỉ áp dụng cho archive tạo sau thay đổi này; archive cũ không có `digests` hoặc `storageBytes` thì bỏ qua các mục đó (chỉ `counts` luôn được so).
  Job backup in `changed during backup: <khóa>` ra stderr nhưng không fail.
- Job lỗi: GitHub gửi email cho người kích hoạt hoặc người sửa workflow gần nhất; kiểm tra
  Actions mỗi tuần cho tới khi đã quen.

## 3. Khôi phục production

Chỉ làm khi đã quyết định khôi phục; dừng mọi ghi vào hệ thống trước (tạm tắt app trên Vercel).

1. Tải bản cần dùng và file `.sha256` từ B2 (web hoặc `rclone`); `sha256sum -c <tên>.sha256`.
2. Giải mã: `age -d -i zeno-backup.key <tên>.tar.zst.age | zstd -d | tar -x -C restore/`.
3. Chọn đích: **project Supabase mới** (an toàn hơn, đổi URL/key trên Vercel sau) hoặc project cũ
   sau khi đã chắc chắn dữ liệu hiện tại không dùng được.
4. Nạp DB (theo hướng dẫn backup/restore CLI của Supabase). Nếu `roles.sql` báo `42501`, role
   đang dùng không đủ quyền sửa role hệ thống: trên stack local dùng `supabase_admin`, trên cloud
   làm theo hướng dẫn khôi phục của Supabase cho project mới:

   ```bash
   psql --single-transaction -v ON_ERROR_STOP=1 \
     -f restore/db/roles.sql -f restore/db/schema.sql \
     -c 'SET session_replication_role = replica' \
     -f restore/db/data.sql "$TARGET_DB_URL"
   ```

5. Nạp Storage: `rclone copy restore/storage/<bucket> <remote>:<bucket>` cho sáu bucket
   `building-invoice-assets`, `contract-documents`, `expense-receipts`, `tenant-documents`,
   `tenant-id-images`, `user-avatars`. Tạo bucket trước nếu là project mới, giữ nguyên chế độ private.
6. Đối chiếu: chạy `scripts/backup/manifest.sql` lên đích và so với `restore/manifest.json` bằng
   `node scripts/backup/compare-manifest.mjs`.
7. **Secret Vault** không khôi phục được sang project khác (mã hoá bằng khoá của project). Nhập lại:
   `nitro_scheduler_base_url`, `invoice_email_dispatch_secret`,
   `tenant_notifications_dispatch_secret`, `operations_report_auto_close_secret`,
   `contract_amendments_apply_secret`, `contract_documents_cleanup_secret`,
   `ai_retention_cleanup_secret`. Giá trị lấy từ biến môi trường Vercel tương ứng.
8. **Cron:** `select jobname, schedule, active from cron.job order by jobname;` phải khớp danh sách
   trong [scheduled-workers](./scheduled-workers.md).
9. Bật lại app, smoke test đăng nhập, xem hoá đơn, tải một tài liệu.

## 4. Xoay khoá

- Lộ `SUPABASE_DB_URL`: đổi mật khẩu DB trong Supabase, cập nhật secret và biến Vercel.
- Lộ private key `age`: tạo cặp mới, đổi `ops/backup/age-recipient.txt` và `AGE_SECRET_KEY`. Các
  bản cũ vẫn mã hoá bằng khoá cũ: giữ khoá cũ trong password manager tới khi bản cũ hết hạn (186
  ngày).

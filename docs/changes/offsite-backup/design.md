---
type: Design
title: "Offsite backup"
status: stable
tags: [security, database, deployment, design]
---

# Thiết kế: backup ngoài Supabase cho production

Ngày lập: **18/12/2026**. Đóng [R-013](../zeno-house-v2-optimization/risk-register.md), S6 và
mở khoá P10-3 của [V2](../zeno-house-v2-optimization/implementation-plan.md). Sửa lại quyết định
D-01 ("chưa backup") theo quyết định của chủ dự án ngày 18/12/2026.

## 1. Vì sao

Production là DB duy nhất (không có staging), chứa dữ liệu tiền thật, đang ở gói Free: 0 bản
backup, không PITR. Bước tiếp theo của V2 là chạy Playwright E2E ghi dữ liệu thẳng vào toà QA trên
production. Một test viết sai hoặc một migration lỗi hiện không có đường khôi phục. Backup phải có
và phải được chứng minh khôi phục được **trước** khi chạy E2E.

## 2. Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**

- Mỗi đêm một bản backup gồm toàn bộ DB (kể cả tài khoản `auth.users`/`auth.identities`) và năm
  bucket Storage: tài liệu hợp đồng (DOCX), avatar, tài sản hồ sơ hoá đơn, tài liệu người thuê,
  ảnh giấy tờ tuỳ thân.
- Mã hoá trước khi rời runner; lưu ngoài Supabase.
- Giữ 14 bản ngày, 8 bản tuần, 6 bản tháng (D-01).
- RPO ≤ 24 giờ; RTO ≤ 4 giờ, chỉ tính là đạt sau một lần tập khôi phục có ghi nhận.
- Có workflow tập khôi phục vào DB tạm và đối chiếu số dòng và tổng tiền chính.
- Job lỗi thì chủ dự án biết (email lỗi workflow mặc định của GitHub).

**Không làm**

- PITR, RPO dưới 24 giờ.
- Tự động khôi phục vào production. Khôi phục production luôn là thao tác tay theo runbook.
- Backup biến môi trường Vercel và secret trong Vault ở dạng đọc được (xem §6).

**Tuyệt đối tránh**

- Dữ liệu chưa mã hoá, số tiền hoặc dữ liệu cá nhân xuất hiện trong log, artifact hay cache của
  GitHub Actions. **Repo là public**: log và artifact ai đăng nhập GitHub cũng đọc được.
- Private key nằm trong repo hoặc trên runner của job backup.
- Job backup ghi bất cứ thứ gì vào production, hoặc giữ lock lâu trên production.

## 3. Ràng buộc

- Repo `tungnguyen10/zeno-house` public; workflow chỉ chạy theo `schedule` và
  `workflow_dispatch`, không bao giờ theo `pull_request`, để PR từ fork không chạm được secret.
- Runner GitHub chỉ có IPv4; kết nối trực tiếp của Supabase Free là IPv6, nên dùng **session
  pooler** (cổng 5432).
- Postgres 17 (`supabase/config.toml`); công cụ dump phải cùng major version.
- Không chạy container trên máy của chủ dự án (AGENTS.md); Docker trên runner GitHub thì được.
- Backblaze B2 (tài khoản vùng US East): 10 GB miễn phí; tải về miễn phí trong hạn mức hằng ngày.

## 4. Các hướng đã cân nhắc

| Hướng | Được | Mất |
| --- | --- | --- |
| A. Nâng Supabase Pro | Backup DB hằng ngày giữ 7 ngày, không phải code | ~25 USD/tháng; không gồm file Storage; khôi phục thường là đè lên chính project nên khó tập khôi phục độc lập |
| **B. GitHub Actions → kho ngoài (chọn; R2, sau đổi sang Backblaze B2)** | Miễn phí; gồm cả Storage; mã hoá phía client; tập khôi phục được | Khoảng 1 ngày làm; chủ dự án tạo tài khoản R2 và nhập secret |
| C. Cron trên Mac của chủ dự án | Dễ nhất | Chỉ chạy khi máy bật; bản backup nằm trên máy dùng hằng ngày |

Chủ dự án chọn **B** ngày 18/12/2026.

## 5. Thiết kế

### 5.1 Job backup — `.github/workflows/backup.yml`

- Chạy 19:00 UTC mỗi ngày (02:00 giờ Việt Nam) và chạy tay qua `workflow_dispatch`. Một job,
  `concurrency` một lượt, timeout 60 phút. Mọi action được ghim theo commit SHA.
- **DB:** Supabase CLI `supabase db dump --db-url "$SUPABASE_DB_URL"` ba lần: roles
  (`--role-only`), schema, data (`--data-only --use-copy`).
- **Manifest:** sau khi dump, chạy một truy vấn chỉ đọc trên production lấy số dòng từng bảng
  của `public` và `auth`, cùng vài tổng tiền chính (tổng `invoices.total_amount`,
  `invoices.paid_amount`, tổng `contract_payments.amount` theo `payment_type`). Lưu thành `manifest.json` **bên trong** gói
  mã hoá, không in ra log. Thời điểm lấy manifest sát thời điểm dump; chênh lệch nhỏ do ghi xen
  giữa được chấp nhận và xử lý ở §5.3.
- **Storage:** `rclone` đọc qua endpoint S3 của Supabase Storage, sao năm bucket về thư mục tạm.
- **Đóng gói:** `tar` + `zstd`, rồi `age -r <public key>`. Tên `zeno-backup-YYYYMMDD.tar.zst.age`,
  kèm file `.sha256`. Thư mục tạm bị xoá cuối job, kể cả khi lỗi.
- **Tải lên B2:** luôn ghi vào `daily/`; thêm `weekly/` vào Chủ nhật, `monthly/` vào ngày 1.
- **Giữ bản:** dùng lifecycle rule của bucket B2 theo prefix (ẩn sau N ngày, xoá 1 ngày sau đó): `daily/` 14 ngày, `weekly/` 56 ngày,
  `monthly/` 186 ngày. Không viết code xoá.
- **Log:** chỉ in tên file, kích thước, số file mỗi bucket, thời gian. Không `set -x` trên bước
  có secret; không upload artifact.

### 5.2 Khoá mã hoá

- Chủ dự án tạo cặp khoá bằng `age-keygen` trên máy mình. Public key commit vào
  `ops/backup/age-recipient.txt`. Private key cất trong password manager và một bản offline.
- Job backup chỉ cần public key, nên runner backup không bao giờ giải mã được.

### 5.3 Tập khôi phục — `.github/workflows/backup-restore-drill.yml`

- Chạy tay và chạy tự động ngày 2 mỗi tháng. Gắn GitHub Environment `restore-drill` có
  **người duyệt bắt buộc** là chủ dự án; private key `age` là secret của environment này
  (xem §8, mục chờ chủ dự án xác nhận).
- Các bước: tải bản mới nhất từ B2, kiểm tra sha256, giải mã, `supabase start` trên runner
  (Docker của runner, không phải máy chủ dự án), nạp roles → schema → data, kiểm tra số file
  Storage.
- Đối chiếu DB vừa khôi phục với `manifest.json` trong gói: số dòng từng bảng khớp chính xác,
  các tổng tiền khớp chính xác. Không đọc production trong lúc tập.
- Log chỉ in tên bảng kèm PASS/FAIL và tổng thời gian; **không in số dòng hay số tiền**. Job
  fail nếu có mục FAIL hoặc tổng thời gian vượt RTO 4 giờ.
- Kết quả mỗi lần tập (ngày, tên bản backup, PASS/FAIL, thời gian) được ghi tay vào
  `docs/changes/offsite-backup/verification.md`.

### 5.4 Secret do chủ dự án nhập

| Secret | Dùng cho |
| --- | --- |
| `SUPABASE_DB_URL` | Chuỗi session pooler, cổng 5432 |
| `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY` | Đọc Storage |
| `B2_BUCKET`, `B2_KEY_ID`, `B2_APPLICATION_KEY` | Ghi B2 (key Read and Write) |
| `AGE_SECRET_KEY`, `B2_BUCKET`, `B2_READ_KEY_ID`, `B2_READ_APPLICATION_KEY` (chỉ trong environment `restore-drill`) | Giải mã và đọc B2 khi tập khôi phục |

Key B2 của job backup là "Read and Write" chỉ trên bucket backup; key của job tập khôi phục là
"Read Only". Bucket bật Object Lock (Governance, 14 ngày) nên lộ key backup cũng không xoá được bản
trong 14 ngày gần nhất; chỉ khoá master của chủ dự án mới vượt được Governance.

### 5.5 Bảo mật

- Environment `restore-drill`: người duyệt bắt buộc là chủ dự án; **chỉ nhánh `main` và
  `develop` được dùng environment** (deployment branch rule), để workflow sửa trên nhánh khác
  không lấy được private key.
- Cả hai workflow: chỉ `schedule` và `workflow_dispatch`, không `pull_request` hay
  `pull_request_target`; `permissions: contents: read`; action ghim SHA; không artifact, không
  cache; xoá file giải mã và dump trong bước `if: always()`.
- Rủi ro còn lại, chủ dự án chấp nhận ngày 18/12/2026: (1) `SUPABASE_DB_URL` chứa mật khẩu
  `postgres`, là secret mạnh nhất, mạnh hơn private key; tách role chỉ đọc là việc tiếp theo nếu
  dump vẫn đủ. (2) Tài khoản GitHub của chủ dự án là điểm tin cậy chung; phải bật 2FA hoặc
  passkey. (3) Private key nằm trong secret của GitHub.

### 5.6 Tài liệu

- Runbook `docs/development/backup.md`: tạo khoá, tạo bucket B2 và lifecycle rule, nhập secret,
  chạy tay, quy trình khôi phục production từng bước (vào project mới hoặc vào chính project),
  cách nhập lại secret Vault sau khi khôi phục.
- Cập nhật V2: D-01 (quyết định mới), R-013 (đóng sau lần tập khôi phục đầu tiên PASS), S6,
  P10-3 (mở khoá).

## 6. Giới hạn đã biết

- Secret trong Vault (`nitro_scheduler_base_url`, secret gửi email, ...) được mã hoá bằng khoá
  của chính project Supabase nên không đọc được sau khi khôi phục sang project khác. Runbook liệt
  kê các secret cần nhập lại.
- Lịch `pg_cron` nằm trong bảng `cron.job`; runbook nêu cách kiểm tra lại sau khôi phục.
- Biến môi trường Vercel không nằm trong backup.
- Bản backup nhất quán ở mức một lần dump. Storage và DB được sao ở hai thời điểm gần nhau nên có
  thể lệch vài file mới tải lên.

## 7. Để người làm tự quyết

- Cờ chính xác của Supabase CLI, mức nén `zstd`, cấu hình `rclone`.
- **Bắt buộc kiểm tra ngay lần chạy đầu:** dump dữ liệu có gồm `auth.users` và
  `auth.identities` không. Nếu mặc định bị loại, thêm schema `auth` một cách tường minh.
- Danh sách tổng tiền trong manifest, miễn là đọc được từ bảng hoá đơn và khoản thu hợp đồng.

## 8. Quyết định của chủ dự án và các lựa chọn do người thiết kế đề xuất

- **Chủ dự án quyết (18/12/2026):** hướng B; sau đó cùng ngày đổi kho từ Cloudflare R2 sang
  **Backblaze B2** (vùng US East), workflow dùng backend `b2` của `rclone`; Playwright chạy trên toà QA của production sau khi
  có backup.
- **Chủ dự án quyết (18/12/2026):** private key nằm trong secret của environment `restore-drill`
  có người duyệt bắt buộc và giới hạn nhánh (§5.5). Không chọn: chủ dự án tự giải mã và tập khôi
  phục trên máy (cần Docker trên máy).
- **Lựa chọn của người thiết kế:** giờ chạy 02:00 VN; lifecycle của kho thay vì code xoá; manifest
  nằm trong gói mã hoá; tách key B2 cho backup và cho tập khôi phục; dùng role `postgres` qua pooler để dump (đơn giản nhất
  để đọc được cả schema `auth`; một role chỉ đọc riêng có thể làm sau nếu dump được đầy đủ).

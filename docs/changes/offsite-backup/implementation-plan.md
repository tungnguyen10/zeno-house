---
type: Implementation Plan
title: "Offsite backup implementation plan"
status: draft
tags: [security, database, deployment, plan]
---

# Kế hoạch triển khai: Offsite backup

> **Cho agent thực thi:** BẮT BUỘC dùng superpowers:subagent-driven-development (khuyến nghị)
> hoặc superpowers:executing-plans để làm từng task. Các bước dùng checkbox (`- [ ]`). Đây là
> checklist duy nhất của change này.

**Mục tiêu:** backup hằng đêm DB production và năm bucket Storage, mã hoá `age`, lưu Cloudflare
R2, kèm workflow tập khôi phục đối chiếu với manifest.

**Kiến trúc:** hai workflow GitHub Actions (`backup.yml`, `backup-restore-drill.yml`) gọi các
helper Node nhỏ trong `scripts/backup/` (tên file, prefix giữ bản, so manifest) và một truy vấn SQL
chỉ đọc. Logic thuần có test Vitest; tính chất bảo mật của workflow được khoá bằng test đọc text
YAML.

**Công nghệ:** GitHub Actions, Supabase CLI (`db dump`, `start`), `psql` 17, `rclone`, `zstd`,
`age`, Node ESM `.mjs`, Vitest.

**Spec:** [design.md](./design.md)

> **18/12/2026:** sau khi thực thi, chủ dự án đổi kho từ Cloudflare R2 sang Backblaze B2. Các
> chỗ ghi R2 dưới đây là lịch sử; secret và thao tác hiện hành nằm trong design §5.4 và
> [runbook](../../development/backup.md).

## Ràng buộc chung

- Repo public: log, artifact, cache không chứa dữ liệu chưa mã hoá, số dòng hay số tiền.
- Trigger chỉ `schedule` và `workflow_dispatch`; cấm `pull_request` và `pull_request_target`.
- `permissions: contents: read`; mọi `uses:` ghim commit SHA 40 ký tự; không
  `actions/upload-artifact`, không `actions/cache`.
- Backup chạy `cron: '0 19 * * *'` (02:00 giờ Việt Nam); tập khôi phục `cron: '0 20 2 * *'`.
- Ngày dùng cho tên file và prefix là **ngày giờ Việt Nam (UTC+7)**.
- Tên gói `zeno-backup-YYYYMMDD.tar.zst.age`, kèm `zeno-backup-YYYYMMDD.tar.zst.age.sha256`.
- Prefix R2: `daily/` luôn; `weekly/` nếu Chủ nhật; `monthly/` nếu ngày 1. Lifecycle: 14 / 56 /
  186 ngày.
- Postgres 17; kết nối qua session pooler cổng 5432.
- Năm bucket Storage lấy đúng tên hằng số trong `server/repositories/contract-documents.ts`,
  `user-avatars.ts`, `building-invoice-profiles.ts`, `tenant-portal/documents.ts`,
  `tenant-portal/identity-images.ts`.
- Không chạy container trên máy của chủ dự án; Docker chỉ trên runner GitHub.
- Không sửa `app/types/database.types.ts`.

## Trọng tâm review

1. Ngày ở ranh giới múi giờ: job chạy 19:00 UTC Thứ bảy là 02:00 Chủ nhật giờ VN, phải ra
   `weekly/` và tên file ngày Chủ nhật (test ở Task 1).
2. Bảng có trong manifest nhưng thiếu trong DB khôi phục, hoặc ngược lại: phải FAIL, không bỏ qua
   (test ở Task 2).
3. Một bước lỗi giữa chừng vẫn phải xoá dump chưa mã hoá (`if: always()`, test ở Task 3).
4. Có người thêm trigger `pull_request` hoặc bỏ ghim SHA sau này: test workflow phải đỏ (Task 3,
   Task 4).
5. Manifest hoặc kết quả so sánh lọt số liệu ra log: đầu ra CLI chỉ được có tên bảng và
   PASS/FAIL (test ở Task 2).

---

### Task 1: Tên gói và prefix giữ bản

**Files:**
- Create: `scripts/backup/naming.mjs`
- Test: `tests/scripts/backup-naming.test.ts`

**Interfaces:**
- Produces: `vnDate(now: Date): { y: number, m: number, d: number, weekday: number }` (weekday 0 =
  Chủ nhật); `archiveName(now: Date): string`; `backupPrefixes(now: Date): string[]`. CLI:
  `node scripts/backup/naming.mjs` in hai dòng `name=<archiveName>` và
  `prefixes=<daily,weekly,...>` cho `$GITHUB_OUTPUT`.

- [ ] **Bước 1: Viết test đỏ**

```ts
it('uses Vietnam date across the UTC boundary', () => {
  const satNightUtc = new Date('2026-12-19T19:00:00Z') // 02:00 Chủ nhật 20/12 giờ VN
  expect(archiveName(satNightUtc)).toBe('zeno-backup-20261220.tar.zst.age')
  expect(backupPrefixes(satNightUtc)).toEqual(['daily', 'weekly'])
})
it('adds monthly on the 1st (VN)', () => {
  expect(backupPrefixes(new Date('2026-12-31T19:00:00Z'))).toEqual(['daily', 'monthly'])
})
it('plain weekday is daily only', () => {
  expect(backupPrefixes(new Date('2026-12-16T19:00:00Z'))).toEqual(['daily'])
})
it('Sunday the 1st gets all three', () => {
  expect(backupPrefixes(new Date('2027-07-31T19:00:00Z'))).toEqual(['daily', 'weekly', 'monthly'])
})
```

- [ ] **Bước 2:** `npx vitest run tests/scripts/backup-naming.test.ts` → FAIL (module chưa có).
- [ ] **Bước 3:** Viết `scripts/backup/naming.mjs`: cộng 7 giờ vào epoch rồi đọc bằng các hàm
  `getUTC*`; không dùng `Intl` hay thư viện ngày. CLI chỉ chạy khi file được gọi trực tiếp.
- [ ] **Bước 4:** Chạy lại → PASS.
- [ ] **Bước 5: Commit** `feat(backup): archive naming and retention prefixes`.

### Task 2: Manifest SQL và so sánh khi tập khôi phục

**Files:**
- Create: `scripts/backup/manifest.sql`, `scripts/backup/compare-manifest.mjs`
- Test: `tests/scripts/backup-manifest.test.ts`

**Interfaces:**
- Produces: `manifest.sql` trả **một** giá trị JSON:
  `{ "counts": { "<schema>.<table>": number }, "sums": { "<key>": string } }`. Số tiền là chuỗi để
  không mất chính xác. `counts` gồm mọi bảng thường của schema `public` và `auth` (đếm bằng
  `count(*)` qua `query_to_xml` hoặc PL/pgSQL `DO` không ghi; không dùng `pg_class.reltuples`).
  `sums` gồm `invoices.total_amount`, `invoices.paid_amount`, và
  `contract_payments.amount:<payment_type>` cho từng `payment_type`.
  Task 3 thêm khoá `storage: { "<bucket>": number }` (số file mỗi bucket) vào `manifest.json`.
- Produces: `compareManifest(expected, actual): Array<{ key: string, ok: boolean }>` (gộp key
  của cả hai bên trong `counts`, `sums`, `storage`, có tiền tố `counts.`/`sums.`/`storage.`, sắp xếp); CLI `node scripts/backup/compare-manifest.mjs <expected.json>
  <actual.json>` in mỗi dòng `<key> PASS|FAIL`, exit 1 nếu có FAIL.

- [ ] **Bước 1: Viết test đỏ**

```ts
it('fails a table missing on either side', () => {
  const r = compareManifest({ counts: { 'public.a': 1 }, sums: {} }, { counts: { 'public.b': 1 }, sums: {} })
  expect(r).toEqual([{ key: 'counts.public.a', ok: false }, { key: 'counts.public.b', ok: false }])
})
it('requires exact sum equality as strings', () => {
  const r = compareManifest({ counts: {}, sums: { 'invoices.paid_amount': '100.00' } },
    { counts: {}, sums: { 'invoices.paid_amount': '100.0' } })
  expect(r[0].ok).toBe(false)
})
it('compares storage file counts per bucket', () => {
  const r = compareManifest({ counts: {}, sums: {}, storage: { docs: 3 } }, { counts: {}, sums: {}, storage: { docs: 2 } })
  expect(r).toEqual([{ key: 'storage.docs', ok: false }])
})
it('CLI output never contains digits from the data', () => {
  // spawn CLI với hai file tạm có counts 123456 và sums '987654.00'
  expect(stdout).not.toMatch(/123456|987654/)
  expect(stdout).toMatch(/^counts\.public\.a (PASS|FAIL)$/m)
})
it('manifest.sql is read-only and covers the required sums', () => {
  const sql = readFileSync('scripts/backup/manifest.sql', 'utf8').replace(/--.*$/gm, '')
  expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop|truncate|create\s+table|grant)\b/i)
  expect(sql).toMatch(/total_amount/); expect(sql).toMatch(/paid_amount/)
  expect(sql).toMatch(/contract_payments/); expect(sql).toMatch(/'auth'/); expect(sql).toMatch(/'public'/)
})
```

- [ ] **Bước 2:** `npx vitest run tests/scripts/backup-manifest.test.ts` → FAIL.
- [ ] **Bước 3:** Viết `compare-manifest.mjs` và `manifest.sql`. Bọc truy vấn trong
  `begin transaction read only; ... ; rollback;` để chắc chắn không ghi.
- [ ] **Bước 4:** Chạy lại → PASS.
- [ ] **Bước 5: Commit** `feat(backup): read-only manifest and drill comparison`.

### Task 3: Workflow backup

**Files:**
- Create: `.github/workflows/backup.yml`, `ops/backup/age-recipient.txt` (một dòng
  `# PLACEHOLDER: chủ dự án dán public key age ở Task 5`)
- Test: `tests/scripts/backup-workflows.test.ts`

**Interfaces:**
- Consumes: CLI của Task 1 (`name`, `prefixes`), `manifest.sql` của Task 2.
- Produces: object trên R2 `<prefix>/zeno-backup-YYYYMMDD.tar.zst.age` và `.sha256`; bên trong gói:
  `db/roles.sql`, `db/schema.sql`, `db/data.sql`, `manifest.json`, `storage/<bucket>/**`.
- Secrets: `SUPABASE_DB_URL`, `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_ACCESS_KEY_ID`,
  `SUPABASE_S3_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_BUCKET`.

- [ ] **Bước 1: Viết test đỏ** (đọc text YAML, dùng chung cho Task 4 qua hàm
  `assertHardened(text: string)` trong cùng file test):

```ts
function assertHardened(y: string) {
  expect(y).toMatch(/^on:\s*\n(\s+(schedule|workflow_dispatch):[\s\S]*?)+$/m)
  expect(y).not.toMatch(/pull_request/)
  expect(y).toMatch(/^permissions:\s*\n\s+contents:\s*read\s*$/m)
  for (const u of y.matchAll(/uses:\s*(\S+)/g)) expect(u[1]).toMatch(/@[0-9a-f]{40}$/)
  expect(y).not.toMatch(/upload-artifact|actions\/cache/)
  expect(y).not.toMatch(/set -x|set -o xtrace/)
}
it('backup workflow is hardened', () => {
  const y = readFileSync('.github/workflows/backup.yml', 'utf8')
  assertHardened(y)
  expect(y).toMatch(/cron:\s*'0 19 \* \* \*'/)
  expect(y).toMatch(/age -R ops\/backup\/age-recipient\.txt/)
  expect(y).not.toMatch(/AGE_SECRET_KEY/)
  expect(y).toMatch(/if:\s*always\(\)[\s\S]*rm -rf/)
})
it('backup dumps the five buckets', () => {
  // đọc tên bucket từ năm repository rồi kiểm tra từng tên có trong backup.yml
})
```

- [ ] **Bước 2:** `npx vitest run tests/scripts/backup-workflows.test.ts` → FAIL.
- [ ] **Bước 3:** Viết `backup.yml`: một job `ubuntu-latest`, `timeout-minutes: 60`,
  `concurrency: { group: backup, cancel-in-progress: false }`. Các bước: checkout → cài Supabase
  CLI, `postgresql-client-17`, `rclone`, `age`, `zstd` → Task 1 CLI ghi output → ba lệnh
  `supabase db dump --db-url "$SUPABASE_DB_URL"` (roles `--role-only`, schema, data
  `--data-only --use-copy`) → `psql -X -At -f scripts/backup/manifest.sql > manifest.json` →
  `rclone copy` năm bucket qua remote S3 tạo bằng biến môi trường `RCLONE_CONFIG_*` (không ghi
  file cấu hình) → ghép số file mỗi bucket vào khoá `storage` của `manifest.json` (bằng `node`, không in ra) → `tar | zstd | age -R ops/backup/age-recipient.txt` → `sha256sum` → upload vào
  từng prefix → in tên, kích thước, số file mỗi bucket. Bước cuối `if: always()` xoá thư mục làm
  việc. Bước có secret không echo biến.
- [ ] **Bước 4:** Chạy lại → PASS; `npm run lint` không lỗi.
- [ ] **Bước 5: Commit** `feat(backup): nightly encrypted backup workflow`.

### Task 4: Workflow tập khôi phục

**Files:**
- Create: `.github/workflows/backup-restore-drill.yml`
- Modify: `tests/scripts/backup-workflows.test.ts`

**Interfaces:**
- Consumes: object R2 của Task 3; `manifest.sql`, `compare-manifest.mjs` của Task 2.
- Secrets (environment `restore-drill`): `AGE_SECRET_KEY`, `R2_ACCOUNT_ID`,
  `R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY`, `R2_BUCKET`.

- [ ] **Bước 1: Thêm test đỏ**

```ts
it('drill workflow is hardened and gated', () => {
  const y = readFileSync('.github/workflows/backup-restore-drill.yml', 'utf8')
  assertHardened(y)
  expect(y).toMatch(/environment:\s*restore-drill/)
  expect(y).toMatch(/cron:\s*'0 20 2 \* \*'/)
  expect(y).not.toMatch(/SUPABASE_DB_URL/)          // không chạm production
  expect(y).toMatch(/compare-manifest\.mjs/)
  expect(y).toMatch(/timeout-minutes:\s*240/)        // RTO 4 giờ
  expect(y).toMatch(/if:\s*always\(\)[\s\S]*rm -rf/)
})
```

- [ ] **Bước 2:** Chạy test → FAIL.
- [ ] **Bước 3:** Viết workflow: tải bản mới nhất trong `daily/` (hoặc tên truyền qua input
  `archive` của `workflow_dispatch`) → `sha256sum -c` → giải mã với key ghi vào file tạm quyền
  600 → `supabase init` + `supabase start` trên runner → nạp `roles.sql`, `schema.sql`,
  `data.sql` vào DB local bằng `psql -v ON_ERROR_STOP=1` → chạy `manifest.sql` lên DB local →
  `compare-manifest.mjs` → kiểm tra số file mỗi bucket bằng nhau giữa thư mục giải nén và manifest
  (in PASS/FAIL theo tên bucket) → in tổng thời gian. Bước cuối `if: always()` xoá key, dump,
  `supabase stop --no-backup`.
- [ ] **Bước 4:** Chạy test → PASS.
- [ ] **Bước 5: Commit** `feat(backup): gated restore drill workflow`.

### Task 5: Runbook, dựng thật và lần chạy đầu (cần chủ dự án)

**Files:**
- Create: `docs/development/backup.md`, `docs/changes/offsite-backup/verification.md`
- Modify: `ops/backup/age-recipient.txt`, `docs/development/index.md` (nếu có danh mục),
  `docs/changes/zeno-house-v2-optimization/{implementation-plan.md,risk-register.md,verification.md}`

- [ ] **Bước 1:** Viết runbook theo design §5.6: tạo khoá `age-keygen`, tạo bucket R2, lifecycle
  14/56/186 ngày theo prefix, bucket lock 14 ngày nếu có, hai token R2 (Read & Write / Read only,
  chỉ bucket backup), lấy chuỗi session pooler, tạo S3 access key của Supabase Storage, tạo
  environment `restore-drill` (người duyệt bắt buộc, chỉ nhánh `main` và `develop`), nhập secret,
  bật 2FA GitHub, quy trình khôi phục production từng bước, danh sách secret Vault và kiểm tra
  `cron.job` sau khôi phục.
- [ ] **Bước 2 (chủ dự án):** làm theo runbook; dán public key vào `ops/backup/age-recipient.txt`.
- [ ] **Bước 3:** Chạy tay `backup.yml` trên `develop`. Kỳ vọng: job xanh; R2 có object
  `daily/…age` và `.sha256`; log không có số liệu.
- [ ] **Bước 4:** Chạy tay `backup-restore-drill.yml`, chủ dự án duyệt. Kỳ vọng: mọi dòng PASS,
  có `counts.auth.users` và `counts.auth.identities`, tổng thời gian dưới 4 giờ. Nếu thiếu hai
  dòng `auth`, sửa lệnh dump data cho có schema `auth` rồi chạy lại Bước 3–4.
- [ ] **Bước 5:** Ghi `verification.md`: ngày, tên bản, PASS/FAIL, thời gian, commit. Cập nhật V2:
  D-01 theo quyết định 18/12/2026, đóng R-013, tick S6, mở khoá P10-3.
  `npm run knowledge:check` → `OKF structure verified`.
- [ ] **Bước 6: Commit** `docs(backup): runbook and first verified restore drill`.

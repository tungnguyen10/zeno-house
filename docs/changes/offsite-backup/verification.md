---
type: Verification
title: "Offsite backup verification"
status: draft
tags: [security, database, deployment, verification]
---

# Xác minh: Offsite backup

## Source (18/12/2026)

- Nhánh `feat/offsite-backup`: `scripts/backup/**`, hai workflow, test
  `tests/scripts/backup-{naming,manifest,finalize-manifest,workflows}.test.ts` (34 test).
- Toàn bộ suite: 711 file / 5232 test pass; `npm run typecheck` 0 lỗi; lint chỉ còn cảnh báo cũ
  `vue/no-v-html` ở `AppAiDevChat.vue`; `check:patterns` sạch.
- Chưa chạy trên hạ tầng thật: chưa có secret, khoá `age`, bucket R2.

## Lần chạy thật

| Ngày | Workflow | Bản backup | Kết quả | Thời gian | Commit |
| --- | --- | --- | --- | --- | --- |
| — | Backup | — | chờ dựng (runbook §1) | — | — |
| — | Restore drill | — | chờ | — | — |

R-013 chỉ được đóng sau lần tập khôi phục đầu tiên PASS, có `counts.auth.users`.

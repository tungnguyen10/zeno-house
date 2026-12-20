---
type: Verification
title: "Offsite backup verification"
status: stable
tags: [security, database, deployment, verification]
---

# Xác minh: Offsite backup

## Source (18/12/2026)

- Nhánh `feat/offsite-backup`: `scripts/backup/**`, hai workflow, test
  `tests/scripts/backup-{naming,manifest,finalize-manifest,workflows}.test.ts` (34 test).
- Toàn bộ suite: 711 file / 5232 test pass; `npm run typecheck` 0 lỗi; lint chỉ còn cảnh báo cũ
  `vue/no-v-html` ở `AppAiDevChat.vue`; `check:patterns` sạch.
- Sau khi chạy thật, thêm 3 bản sửa (mỗi bản có test đỏ trước, xanh sau): đặt `WORK`/`STACK` qua
  `$GITHUB_ENV` vì GitHub không cho `runner.temp` trong `env` cấp job; cài `postgresql-client-17` từ
  apt.postgresql.org; nạp dữ liệu bằng `supabase_admin` trên stack tạm. 37 test backup pass.

## Lần chạy thật

| Ngày | Workflow | Bản backup | Kết quả | Thời gian | Commit |
| --- | --- | --- | --- | --- | --- |
| 18/12/2026 | Backup (main, run 50313139584) | — | FAIL: workflow không parse được (`runner.temp` trong `env` cấp job) | — | `7aca7c5e` |
| 18/12/2026 | Backup (develop, run 50313604310) | `zeno-backup-20261218.tar.zst.age`, 19 MB | PASS: mọi bước xanh, 5 bucket đã sao, log không có số liệu | khoảng 3 phút | `d22b2d05` |
| 18/12/2026 | Restore drill (main, run 50315823264) | — | FAIL: thiếu gói `postgresql-client-17` trên runner | — | `99cf667f` |
| 18/12/2026 | Restore drill (develop, run 50318466862, lần 1) | — | FAIL: `B2_BUCKET` trong environment sai giá trị; đã đặt lại `zeno-house-backup` | — | `4812ddab` |
| 18/12/2026 | Restore drill (develop, run 50318466862, lần 2) | `zeno-backup-20261218.tar.zst.age` | FAIL ở Restore: `42501` tại `roles.sql` (postgres không phải superuser). Tải, checksum, giải mã, dựng stack đều qua | — | `4812ddab` |
| 18/12/2026 | Restore drill (develop, run 50319539899) | `zeno-backup-20261218.tar.zst.age` | **PASS 106/106**: 98 dòng `counts` (gồm `auth.users`, `auth.identities`), 5 dòng `storage`, 3 dòng `sums` | 1 phút | `b8468b89` |

Kết luận: RPO 24 giờ (lịch 02:00 giờ VN), RTO đo được 1 phút cho bước khôi phục tự động, dưới
mục tiêu 4 giờ. R-013 đóng ngày 18/12/2026.

- manifest v2, chưa chạy thật: PENDING `workflow_dispatch` backup rồi drill sau merge.

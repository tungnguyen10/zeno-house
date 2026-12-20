# E2E QA harness

Lập ngày 19/12/2026. Trạng thái: **thiết kế đã duyệt 19/12/2026, đang triển khai**.

Bộ test Playwright chạy trên máy phát triển, với app local trỏ vào DB production và chỉ ghi vào
toà QA nhờ chặn ghi local. Thay thế phần lớn các bước cần hai thiết bị thật trong Wave 6 của
[V2](../zeno-house-v2-optimization/implementation-plan.md): P07-2, R-008, phần còn treo của W5b-3,
và phần phía server của P07-1. Điều kiện trước đã xong: [offsite backup](../offsite-backup/index.md).

- [Thiết kế](./design.md)
- [Kế hoạch triển khai](./implementation-plan.md)
- [Xác minh](./verification.md)

**Biến cần đặt trước khi chạy E2E:** `NUXT_NONPROD_DB_REF` (mã project 20 ký tự trong URL Supabase,
`https://<mã>.supabase.co`) và `NUXT_DEPLOYMENT_ENV` khác `production`. Thiếu hoặc sai mã thì các route ghi
phân loại `qa-guard` bị từ chối với `NONPROD_WRITE_BLOCKED`; 110 route `residual-real-write` không đi qua guard này và vẫn ghi được. Xem
[local-setup](../../development/local-setup.md#production-database-write-guard).

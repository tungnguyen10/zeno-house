# Offsite backup

Lập ngày 18/12/2026. Trạng thái: **hoàn tất 18/12/2026**: backup thật đầu tiên đã lên B2 và tập khôi phục PASS 106/106 ([xác minh](./verification.md)). R-013 đã đóng.

Backup hằng đêm cho DB production và năm bucket Storage, mã hoá phía client bằng `age`, lưu trên
Backblaze B2 ngoài Supabase, kèm workflow tập khôi phục. Đóng rủi ro R-013 và các mục S6, P10-3
của [V2](../zeno-house-v2-optimization/implementation-plan.md); là điều kiện trước khi chạy
Playwright E2E trên toà QA của production.

- [Thiết kế](./design.md)
- [Kế hoạch triển khai](./implementation-plan.md)
- [Xác minh](./verification.md)
- [Runbook](../../development/backup.md)

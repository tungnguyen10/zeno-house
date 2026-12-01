# Tenant notifications and Web Push

Kế hoạch cho hóa đơn mới, thông báo do quản lý gửi và hộp thông báo trong portal.
Trạng thái: **đã chốt kế hoạch ngày 30/11/2026, cập nhật sau review cùng ngày; chưa triển khai**
tính năng hoặc bật gửi thông báo.

Quyết định đã chốt:

- Thông báo hóa đơn cho người đứng tên và roommate hiện tại đủ quyền; mỗi người có inbox/read
  state riêng, push chỉ tới thiết bị đã cho phép nhận.
- Hóa đơn chốt trả phòng cũng tạo thông báo. Sau khi chốt xong, quản lý thu hồi tài khoản portal;
  thu hồi phải tắt mọi thiết bị push của tài khoản đó.
- Giao theo ba bản: **V1a** inbox + hóa đơn (chưa push) → **V1b** Web Push → **V1c** thông báo
  của quản lý.
- Dự án chỉ có production và local, dùng chung DB Supabase production (không có preview/staging).
  Chặn app local phát hành/gửi tới tòa thật là change tiên quyết riêng
  ([local-production-write-guard](../local-production-write-guard/index.md)), bắt buộc trước khi
  bật thông báo cho tòa có cư dân thật; không chặn việc phát triển V1a/V1b.

Ước lượng: **63–86 giờ** cho change này, cộng **9–13 giờ** cho change chặn local (gồm tạo dữ liệu QA).

- [Thiết kế và phạm vi bản đầu](./design.md)
- [Kế hoạch triển khai, ước lượng và nghiệm thu](./implementation-plan.md)
- [Runbook và kiểm chứng Web Push dispatch (V1b)](./verification.md)

Baseline: `feat/tenant-portal-production-pwa`, commit `c4341010597e86e1e3fd6960644117f7fb548778`.
Trước khi ghi kế hoạch, branch đã được cập nhật tới `373a289e81d905b8d18b70b44d440f915d99e7fc`,
giữ commit migration production và database types mới của dự án.
Các yêu cầu PWA hiện tại tiếp tục áp dụng; đây là change riêng về thông báo.

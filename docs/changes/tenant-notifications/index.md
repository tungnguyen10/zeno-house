# Tenant notifications and Web Push

Kế hoạch ngày 30/11/2026 cho hóa đơn mới, thông báo do quản lý gửi và hộp thông báo trong portal.
Trạng thái: **người dùng đã chốt kế hoạch và yêu cầu lưu trên branch hiện tại**; chưa triển khai
tính năng hoặc bật gửi thông báo.
Đã chốt ngày 30/11/2026: thông báo hóa đơn dành cho cả người đứng tên và roommate hiện tại đủ
quyền; mỗi người có inbox/read state riêng, push chỉ tới thiết bị đã cho phép nhận. Ước lượng
cập nhật: 52–76 giờ, khoảng 7–10 ngày công.

- [Thiết kế và phạm vi bản đầu](./design.md)
- [Kế hoạch triển khai, ước lượng và nghiệm thu](./implementation-plan.md)

Baseline: `feat/tenant-portal-production-pwa`, commit `c4341010597e86e1e3fd6960644117f7fb548778`.
Trước khi ghi kế hoạch, branch đã được cập nhật tới `373a289e81d905b8d18b70b44d440f915d99e7fc`,
giữ commit migration production và database types mới của dự án.
Các yêu cầu PWA hiện tại tiếp tục áp dụng; đây là change riêng về thông báo.

# Local production write guard

Change tiên quyết của [Tenant notifications and Web Push](../tenant-notifications/index.md).
Lập ngày 30/11/2026. Trạng thái: **đã triển khai mục 1–4 ở local; chờ xác minh cloud/QA (mục 5)**.

Dự án chỉ có môi trường production và môi trường phát triển local; cả hai dùng chung một DB
Supabase production, không có preview hay staging. Change này chặn phía server việc tạo hóa đơn
hoặc gửi nội dung tới người thuê khi app chạy local, trừ các tòa thử được chỉ định. Ước lượng
**9–13 giờ**. Đã chốt: khi QA, tạo dữ liệu QA riêng và test trên đó; local chỉ ghi vào tòa QA.

Bắt buộc hoàn tất trước khi bật thông báo người thuê cho tòa có cư dân thật. Có thể làm song song
với V1a của tenant notifications.

- [Thiết kế](./design.md)
- [Kế hoạch triển khai](./implementation-plan.md)
- [Xác minh](./verification.md)

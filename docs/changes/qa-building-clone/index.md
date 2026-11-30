# QA building clone

Lập ngày 30/11/2026. Trạng thái: **đã chốt thiết kế, đang triển khai**.

Tạo một tòa QA từ một tòa đang có trên DB production dùng chung, với người thuê giả, để QA test
phát hành hóa đơn, thông báo và Web Push mà không chạm tới cư dân thật. Tòa QA được đánh dấu
`is_qa`, nên luồng [chặn ghi khi chạy local](../local-production-write-guard/index.md) tự cho phép.

- [Thiết kế](./design.md)
- [Kế hoạch triển khai](./implementation-plan.md)
- [Kiểm kê bảng/trigger và bằng chứng xác minh](./verification.md)

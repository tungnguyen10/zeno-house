---
type: Design
title: "Local production write guard"
status: draft
tags: [security, billing, deployment, notifications, design]
---

# Thiết kế: chặn ghi tới cư dân thật khi chạy local

Ngày lập: **30/11/2026**. Change tiên quyết của
[tenant notifications](../tenant-notifications/design.md), mục 6.

## 1. Vấn đề

Dự án chỉ có hai nơi chạy app: deployment production và máy phát triển local
(`https://localhost:3000`). Cả hai dùng chung **một DB Supabase production**; không có preview hay
staging. Khi app local phát hành hóa đơn cho tòa thật:

- Hóa đơn thật được ghi vào sổ của người thuê thật.
- Trigger `invoices_enqueue_email_delivery` đưa email vào outbox; Cron production gửi đi, dù máy
  local không có khóa Resend.
- Khi có tenant notifications, inbox và push cũng được tạo theo đường này và Cron production gửi.

Không có khóa gửi ở local **không** phải là cách ly: job nằm trong DB chung và được production xử lý.
Hiện chưa có cấu hình server cho biết app đang chạy ở production hay local. Ngoài ra, các cờ AI
phát hành/phát hành lại hóa đơn trong `nuxt.config.ts` mặc định **bật** khi không phải bản build
production, tức là bật ở local.

### Quyết định ngày 30/11/2026

Người dùng đang test ở local trên tòa nhà thật trong lúc phát triển. **Đã chốt:** khi QA, người QA
tạo dữ liệu QA riêng (tòa, phòng, hợp đồng, tài khoản portal do họ kiểm soát) trên DB production và
test trên đó; không dùng dữ liệu cá nhân của người thuê thật. Guard chỉ cho local phát hành hóa đơn
và gửi thông báo vào các tòa QA trong allowlist. Không chọn phương án hộp xác nhận hoặc bỏ guard.

## 2. Phạm vi

Được chặn khi app không chạy ở production và tòa không nằm trong allowlist thử:

| Thao tác | Đường hiện có |
| --- | --- |
| Phát hành hóa đơn theo kỳ | `issue_period_invoices` ([invoices repository](../../../server/repositories/billing/invoices.ts)) |
| Phát hành và thu tiền | `issue_and_pay` ([issue-and-pay service](../../../server/services/billing/issue-and-pay.ts)) |
| Phát hành lại | `reissue_invoice_with_audit` |
| Hóa đơn chốt trả phòng | Các RPC `contract_checkout_*` qua [checkout repository](../../../server/repositories/checkout.ts) có tạo hóa đơn |
| Hóa đơn do AI tạo/phát hành lại | Các thao tác AI gọi tới những đường trên |
| Gửi/gửi lại email hóa đơn thủ công | `enqueue_invoice_email_delivery` và luồng resend |
| Publish thông báo của quản lý | Thêm khi tenant notifications V1c triển khai |

Ngoài phạm vi: chặn mọi thao tác ghi khác từ local (thanh toán, void, sửa hợp đồng). Đó là rủi ro
có sẵn về dữ liệu nhưng không trực tiếp gửi nội dung tới người thuê; ghi nhận là rủi ro còn lại.
Tách một project Supabase riêng cho phát triển là hướng dài hạn, không thuộc change này.

## 3. Quy tắc

- Môi trường lấy từ cấu hình server: `NUXT_DEPLOYMENT_ENV` nếu được đặt, nếu không thì `VERCEL_ENV`
  do Vercel tự cấp cho deployment. Không dùng header, query hay cờ phía client.
- **Fail-closed:** chỉ giá trị `production` mới bỏ qua guard. Máy local không có `VERCEL_ENV` nên
  mặc định bị chặn; thiếu biến hoặc giá trị lạ đều coi là không phải production.
- Allowlist tòa thử cho local: `NUXT_NONPROD_WRITE_BUILDING_IDS` (UUID, phân tách bằng dấu phẩy).
  Production bỏ qua allowlist này.
- Nếu thật sự cần thao tác tòa thật từ máy local, người vận hành phải chủ động đặt
  `NUXT_DEPLOYMENT_ENV=production` trong `.env` local. Đây là lựa chọn có ý thức, không phải mặc định.
- Building ID được xác định phía server từ kỳ hóa đơn, hợp đồng hoặc hóa đơn, không lấy từ body.
- Bị chặn trả lỗi 403 với mã `NONPROD_WRITE_BLOCKED` và thông điệp tiếng Việt rõ ràng; log server
  không chứa dữ liệu người thuê. Không ghi DB, không tạo audit nghiệp vụ.

## 4. Kiến trúc

- Một helper server `assertTenantFacingWriteAllowed(event, buildingId, action)` đọc runtime config.
- Gọi trong **service** trước khi gọi repository/RPC, theo quy ước service sở hữu quyền và rule.
- Một test tĩnh liệt kê các tên RPC trong phạm vi và xác nhận mọi service gọi chúng đều đi qua
  guard, để đường mới thêm sau này không vô tình bỏ qua.
- Không thêm gate trong SQL ở change này: DB không xác định tin cậy được nơi gọi. Gate tạo thông
  báo theo tòa của tenant notifications vẫn kiểm tra trong DB như lớp phòng thủ thứ hai.

## 5. Trải nghiệm

Thao tác bị chặn hiển thị qua cơ chế lỗi hiện có, ví dụ: **“Môi trường phát triển không được phát
hành hóa đơn cho tòa nhà thật.”** Không thêm banner hoặc component mới.

## 6. Rollout

0. Khi bắt đầu QA, tạo dữ liệu QA qua UI/API hiện có (không migration seed) và ghi building ID vào
   allowlist local.
1. Đặt `NUXT_DEPLOYMENT_ENV=production` tường minh trên Vercel Production (dù `VERCEL_ENV` đã có),
   deploy và kiểm tra production không đổi hành vi.
2. Đặt `NUXT_NONPROD_WRITE_BUILDING_IDS` trong `.env` local và cập nhật hướng dẫn
   [local setup](../../development/local-setup.md).
3. Chạy local: phát hành ở tòa thử thành công; ở tòa thật bị chặn và SQL xác nhận không có hóa đơn
   hoặc dòng outbox mới.

Rollback: gỡ biến môi trường không mở khóa local (fail-closed); muốn mở phải sửa source hoặc chủ
động đặt `NUXT_DEPLOYMENT_ENV=production`.

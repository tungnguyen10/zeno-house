---
type: Verification
title: "Local production write guard — call-site inventory and local verification"
status: draft
tags: [security, billing, deployment, verification]
---

# Xác minh: local production write guard

Ngày: **30/11/2026**. Thiết kế: [design.md](./design.md). Kế hoạch:
[implementation-plan.md](./implementation-plan.md). Bản ghi này chỉ chứa bằng chứng local (mục 1–4
và phần chạy lệnh của 5.1). Các bước cloud/QA (5.0, 5.2, 5.3) chưa thực hiện.

## 1.1 Danh sách call site

Guard: `assertTenantFacingWriteAllowed(event, buildingId, action)` trong
`server/utils/tenant-facing-write-guard.ts`. Building ID luôn lấy từ bản ghi đã tải phía server,
sau `assertBuildingScope`.

| RPC / ghi | Repository | Service gọi | Building ID từ | Action |
| --- | --- | --- | --- | --- |
| `issue_period_invoices` | `InvoiceRepository.issuePeriodWithAudit` | `InvoiceService.issueInvoices` | kỳ hóa đơn | `invoice.issue` |
| `reissue_invoice_with_audit` | `InvoiceRepository.reissueWithAudit` | `InvoiceService.reissueInvoice` | kỳ của hóa đơn đã hủy | `invoice.reissue` |
| `issue_and_pay` | gọi RPC trực tiếp trong service | `IssueAndPayService.issueAndPay` | kỳ hóa đơn | `invoice.issue_and_pay` |
| `contract_checkout_issue_final` | `CheckoutRepository.issueFinal` | `CheckoutService.issueFinal` | hợp đồng | `checkout.issue_final` |
| `contract_checkout_confirm` | `CheckoutRepository.confirm` | `CheckoutService.confirm` | hợp đồng | `checkout.confirm` |
| `enqueue_invoice_email_delivery` | `InvoiceEmailDeliveryRepository.enqueue` | `InvoiceEmailDeliveryService.enqueue` (theo từng hóa đơn) | kỳ của hóa đơn | `invoice_email.enqueue` |
| `resend_invoice_email_delivery` | `InvoiceEmailDeliveryRepository.resend` | `InvoiceEmailDeliveryService.resend` | kỳ của hóa đơn | `invoice_email.resend` |
| `publish_tenant_announcement` | `TenantAnnouncementRepository.publish` | `TenantAnnouncementService.publish` | tòa nhà trong URL (đã resolve phía server) | `announcement.publish` |

Đường AI (gián tiếp, đi qua service đã có guard):

- `ISSUE_INVOICES_EXECUTOR` → `InvoiceService.issueInvoices`.
- `REISSUE_INVOICE_EXECUTOR` → `InvoiceService.reissueInvoice`.
- Không có executor AI nào gọi `issue_and_pay`, checkout hay email hóa đơn.

Các RPC `contract_checkout_*` khác: theo định nghĩa mới nhất trong `supabase/migrations/**`, chỉ
`contract_checkout_issue_final` và `contract_checkout_confirm` chèn vào `public.invoices`.
`contract_checkout_correct` thêm dòng điều chỉnh vào hóa đơn đã có (không tạo hóa đơn, không kích
hoạt trigger email `after insert on invoices`); `contract_checkout_charge` chỉ tạo khoản phát sinh.
Hai đường này không nằm trong phạm vi.

Đường ghi trực tiếp còn lại: `InvoiceRepository.issueOne` chèn thẳng vào `invoices` nhưng hiện không
có caller. Test tĩnh coi đây là đường được bảo vệ, nên mọi caller mới phải gọi guard.

Đường gửi email tự động: trigger `invoices_enqueue_email_delivery` chạy khi chèn hóa đơn, nên được
chặn gián tiếp vì mọi đường tạo hóa đơn ở trên đều có guard.

## Test tự động

- `tests/server/utils/tenant-facing-write-guard.test.ts`: production cho qua; local, thiếu biến, giá
  trị lạ (`Production`, có khoảng trắng) bị chặn; tòa trong allowlist cho qua; allowlist rỗng, UUID
  sai, `*` không mở khóa; log không chứa dữ liệu người thuê.
- Test service (bị chặn thì không gọi repository/RPC, không tạo audit):
  `tests/server/billing/invoice-service.test.ts`, `tests/server/billing/issue-and-pay.test.ts`,
  `tests/server/contracts/checkout-service.test.ts`,
  `tests/server/invoice-email/delivery-service.test.ts`.
- Test tĩnh `tests/server/billing/tenant-facing-write-guard-coverage.test.ts`: tự suy ra các
  phương thức repository gọi RPC trong phạm vi (hoặc chèn trực tiếp vào `invoices`), rồi yêu cầu mọi
  call site ngoài repository gọi guard trước trong cùng phương thức; đồng thời đối chiếu migration để
  mọi RPC `contract_checkout_*` tạo hóa đơn đều nằm trong danh sách.

## 5.1 Lệnh local

Kết quả lệnh được ghi trong báo cáo task G1 khi commit. Các bước 5.0, 5.2, 5.3 (dữ liệu QA, biến
môi trường Vercel, xác nhận SQL) còn chờ.

---
type: Verification Record
title: "QA building clone — table and trigger inventory"
status: draft
tags: [qa, buildings, billing, verification, inventory]
---

# QA building clone — kiểm kê bảng và trigger

Lập 30/11/2026 từ `supabase/migrations/**` (mới nhất `20261204090000`) cho
[thiết kế](./design.md) và [kế hoạch](./implementation-plan.md). Migration của change:
`supabase/migrations/20261205090000_qa_building_clone.sql`; kiểm tra chỉ đọc:
`supabase/verification/qa_building_clone.sql`.

Cột chỉ có trên cloud (lệch so với migration, thấy trong `app/types/database.types.ts`):
`buildings.reserve_fund_rate_percent`, `meter_readings.{consumption, old_reading, new_reading,
is_adjusted, adjustment_reason, updated_by}`. Tất cả đều tùy chọn khi insert; bản sao **không** copy
chúng (danh sách cột tường minh chỉ dùng cột có trong migration). `reserve_fund_rate_percent` để null
có chủ đích: tòa QA không tích lũy quỹ.

## Bảng theo tòa

| Bảng | Quyết định | Ghi chú |
| --- | --- | --- |
| `buildings` | Tạo mới | `is_qa = true`, `qa_source_building_id`, slug/code QA duy nhất, `is_hidden = false` |
| `service_catalog` (dòng có `building_id`) | Copy | Mục dịch vụ riêng của tòa; `code` toàn cục duy nhất → `qa-<short>-<code>` |
| `building_services` | Copy | `catalog_id` ánh xạ nếu là mục riêng của tòa gốc |
| `building_invoice_profiles` | Copy | Đường dẫn QR/logo dùng chung đối tượng Storage của tòa gốc (xem rủi ro) |
| `building_invoice_email_settings` | Tạo mới, `auto_send_enabled = false` | Ghi **trước** khi insert hóa đơn |
| `building_contract_profiles` | Copy | Thông tin bên cho thuê (owner), không phải người thuê |
| `building_inventory_templates` | Copy | |
| `building_tenant_notification_settings` | **Không** copy | Không có dòng → thông báo hóa đơn tắt cho tòa QA |
| `user_building_assignments` | Copy | `approval_claim_token = null`, `created_by = p_actor` |
| `rooms` | Copy | `code = <qa building code>-<slug>` (code phòng toàn cục duy nhất) |
| `room_inventory_items` | Copy | |
| `meter_devices` | Không tồn tại | Bị xóa ở `20260530400000_simplify_meter_readings.sql`, không tạo lại (không có trong `database.types.ts`) |
| `tenants` | Tạo người thuê giả | "QA Người thuê N", SĐT `01xxxxxxxx` chưa tồn tại, email `qa+<short>-N@zenohouse.invalid`, code `qa-<short>-NNNN`; không CCCD/ảnh/địa chỉ/ngày sinh |
| `contracts` | Copy (đang hiệu lực + được hóa đơn/phí phát sinh tham chiếu) | `contract_code = qa-<short>-<code>`; `previous_contract_id` chỉ giữ khi hợp đồng trước cũng được copy |
| `contract_occupants` | Copy (của hợp đồng được copy) | Người ở của hợp đồng không còn hiệu lực mà chưa có ngày rời được đóng ở `greatest(move_in_date, end_date)` |
| `contract_services` | Copy | `catalog_id` ánh xạ như `building_services` |
| `contract_payments` | Copy trừ hợp đồng `renewed` | Trigger `a_contract_payments_renewed_lock` chặn insert vào hợp đồng đã gia hạn |
| `contract_inventory_items` | Copy | Hợp đồng QA không có tài liệu nên khóa không kích hoạt |
| `contract_vehicles` | Không copy | Biển số/chủ xe là dữ liệu cá nhân; không dùng trong tính hóa đơn |
| `contract_documents`, `contract_create_drafts` | Không copy | Tài liệu đã phát hành/bản nháp chứa dữ liệu thật |
| `contract_amendments`, `contract_renewals` | Không copy | Lịch sử thao tác; không cần cho hóa đơn |
| `contract_checkouts`, `contract_checkout_sources/statements/final_bills/refunds` | Không copy | Sổ checkout; hóa đơn checkout vẫn được copy như hóa đơn thường (xem `invoice_charges`, `invoice_payments`) |
| `room_assignments` | Không tồn tại | Bị xóa ở `20260530000000_drop_room_assignments.sql` |
| `meter_readings` | Copy (tháng + bàn giao của hợp đồng được copy) | |
| `billing_periods` | Copy | Kỳ `closed` được insert là `collecting`, đóng lại sau khi copy thanh toán |
| `billing_utility_usages` | Copy | Tham chiếu chỉ số không được copy → null |
| `billing_incidental_charges` | Copy | `operation_id` mới |
| `invoices` | Copy | `invoice_code = qa-<short>-<code>`; không copy cột sinh `overdue_date` |
| `invoice_charges` | Copy | `source_id` ánh xạ nếu trỏ tới bản ghi được copy; bỏ khóa metadata checkout |
| `invoice_payments` | Copy | Nguồn `deposit`/`credit` (gắn sổ checkout không copy) chuyển thành `cash` |
| `billing_audit_events`, `audit_events`, `audit_operations` | Không copy | Chỉ thêm 1 audit `building.qa_cloned` + 1 marker idempotency |
| `invoice_email_deliveries`, `invoice_email_webhook_events` | Không copy | |
| `tenant_notifications`, `tenant_notification_recipients`, `tenant_announcements` | Không copy | |
| `tenant_push_subscriptions`, `tenant_push_deliveries` | Không copy | |
| `tenant_user_links`, `access_requests`, `support_requests`, `tenant_ocr_usage` | Không copy | Tài khoản portal, liên kết, yêu cầu hỗ trợ |
| `building_expenses`, `building_fixed_costs`, `recurring_expenses`, `prepaid_expenses`, `building_other_incomes`, `operations_report_periods` | Không copy | Báo cáo vận hành ngoài phạm vi |
| `reserve_funds`, `reserve_fund_transactions`, `building_reserve_fund_rates`, `shared_expenses`, `shared_expense_buildings` | Không copy | Tránh tích lũy quỹ cho tòa QA; sổ quỹ tòa gốc không bị chạm |
| `ai_conversations`, `ai_messages`, `ai_action_plans` | Không copy | |

## Văn bản tự do

Không copy văn bản có thể chứa tên người thật: `contracts.notes`, `contract_services.notes`,
`contract_payments.note`, `contract_inventory_items.note`, `meter_readings.notes`,
`billing_utility_usages.note`, `billing_incidental_charges.note`, `invoices.notes`,
`invoice_payments.note`, `invoices.void_reason`, `invoice_payments.delete_reason`. Nơi bắt buộc có lý
do (`invoices_void_reason_required` cho hóa đơn hủy; thanh toán đã xóa) dùng chữ trung tính "Bản sao QA".
`billing_utility_usages.reason` là danh mục có check (`normal`, `replacement`, …), không phải văn bản tự
do, nên giữ nguyên. Ghi chú đồ đạc phòng/mẫu và mô tả phòng/tòa là dữ liệu tài sản, giữ nguyên.

## Trigger trên các bảng được insert

| Bảng | Trigger | Quyết định |
| --- | --- | --- |
| `buildings` | `buildings_set_updated_at` (update); mới: `buildings_lock_qa_flag` | Chịu được. Trigger mới chặn mọi thay đổi `is_qa` và `qa_source_building_id` sau khi tạo |
| `tenants` | `tenants_normalize_identity` (before insert) | Chịu được: SĐT `01` + 8 số đã ở dạng chuẩn, `id_number` null |
| `contracts` | `contracts_tenant_availability` (before insert) | Chịu được: ánh xạ người thuê 1-1, dữ liệu gốc đã thỏa ràng buộc; lỗi `TENANT_BUSY` (dữ liệu cũ lệch) làm rollback toàn bộ và được báo lại |
| `contracts` | `contract_deposit_source_insert` (after insert) | Chịu được: tạo nguồn cọc cho **hợp đồng QA** (đúng phạm vi tòa QA) |
| `contract_occupants` | `contract_occupants_tenant_availability` | Chịu được; người ở mở của hợp đồng không hiệu lực được đóng trước để không xung đột |
| `contract_payments` | `a_contract_payments_renewed_lock` | Tránh: không copy phiếu thu của hợp đồng `renewed` |
| `contract_payments` | `contract_checkout_receipt_insert` | Chịu được: insert là no-op từ `20261110090000` |
| `contract_inventory_items` | `contract_inventory_items_lock` | Chịu được: hợp đồng QA không có tài liệu |
| `meter_readings` | `checkout_meter_scope` | Chịu được: chỉ số bàn giao luôn trỏ tới hợp đồng QA cùng phòng/tòa; tòa QA không có checkout |
| `billing_utility_usages` | `checkout_usage_scope` | Chịu được (như trên) |
| `invoices` | `a_checkout_invoice_code` | Chịu được: mã `qa-…` không khớp `^inv-(checkout|return)-` nên không đánh lại mã |
| `invoices` | `invoices_set_invoice_profile_snapshot` | Chịu được: snapshot gốc được copy; nếu null thì render từ hồ sơ hóa đơn QA |
| `invoices` | `invoices_enqueue_email_delivery` | **Chặn**: `building_invoice_email_settings.auto_send_enabled = false` được ghi trước khi insert hóa đơn |
| `invoices` | `invoices_enqueue_tenant_notification` | **Chặn**: không có dòng `building_tenant_notification_settings` cho tòa QA |
| `invoice_charges` | `checkout_charge_append_scope` | Tránh: bỏ `statement_id`, `final_bill_id`, `checkout_id`, `checkout_charge_key`, `checkout_correction_operation_id` khỏi metadata (cũng tránh trùng index duy nhất `checkout_final_charge_identity`, `checkout_correction_operation`) |
| `invoice_payments` | `billing_period_closed_guard` | Tránh: kỳ đóng được insert ở `collecting`, đóng lại sau khi copy thanh toán (update `billing_periods` chỉ có trigger `updated_at`, không tích lũy quỹ) |
| `invoice_payments` | `checkout_allocation_balance` (deferred) | Chịu được: mọi thanh toán bản sao là `cash`, `checkout_source_id` null |
| `user_building_assignments`, `room_inventory_items`, `building_*`, `service_catalog`, `billing_incidental_charges`, `billing_periods` | chỉ `*_set_updated_at` (update) | Không ảnh hưởng insert |

Không có trigger insert nào ghi vào `audit_events`, `reserve_fund_transactions` hay bảng của tòa gốc.

## Bằng chứng

- Static: `tests/server/buildings/qa-clone-sql.test.ts` (migration + script verification). Mỗi bảng/cột
  được insert phải tồn tại trong schema dựng từ migration (có xử lý `drop table`) **và** trong
  `app/types/database.types.ts` (schema cloud đã sinh).
- Chạy trên cloud (`supabase/verification/qa_building_clone.sql`, clone thử): **chưa chạy** — bước 6
  của kế hoạch, do người dùng thực hiện.

## Rủi ro còn lại

- Hồ sơ hóa đơn QA dùng chung file QR/logo của tòa gốc. Dịch vụ hồ sơ hóa đơn chỉ xóa file cũ nằm
  dưới tiền tố `<building_id>/` của chính tòa, nên thay QR ở tòa QA không xóa file của tòa gốc.
- Tòa QA vẫn xuất hiện trong báo cáo gộp nhiều tòa; chưa có luồng xóa tòa QA.

## Triển khai (30/11/2026)

- Migration `20261205090000_qa_building_clone.sql`: cột `is_qa`/`qa_source_building_id`, trigger
  `buildings_lock_qa_flag` (chặn mọi thay đổi `is_qa`, cả hai chiều), RPC `clone_building_for_qa`.
- Guard `assertTenantFacingWriteAllowed` giờ là async: ngoài production, cho phép id trong allowlist
  hoặc tòa có `buildings.is_qa = true` (đọc DB; lỗi đọc thì từ chối).
- API `POST /api/buildings/[id]/qa-clone` → `BuildingQaCloneService` (capability
  `buildings.qa_clone`: owner + admin; owner phải có scope ghi tòa gốc) → `BuildingQaRepository`.
- UI: nhóm **Bản sao QA** trong phần Nâng cao của trang cài đặt tòa; nhãn QA ở danh sách tòa, hero
  tòa, đầu trang cài đặt và nhãn chữ trong các bộ lọc tòa.
- Kiểm tra tĩnh: vitest toàn bộ, `npm run typecheck`, lint, `npm run knowledge:check` (xem báo cáo
  commit). Kiểm tra giao diện trên trình duyệt: **chưa chạy** (sandbox chặn dev server).

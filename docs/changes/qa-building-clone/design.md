---
type: Design
title: "QA building clone"
status: draft
tags: [qa, buildings, billing, testing, design]
---

# Thiết kế: clone tòa nhà để QA

## Quyết định đã chốt (30/11/2026)

| Điểm | Quyết định |
| --- | --- |
| Người thuê | Tạo người thuê giả: "QA Người thuê N", SĐT/email QA giả, không CCCD, không ảnh giấy tờ |
| Phạm vi | Cấu hình tòa; phòng + đồ đạc; hợp đồng (người đứng tên + roommate); chỉ số điện nước; lịch sử hóa đơn/thanh toán |
| Quyền | Admin, hoặc owner của tòa gốc |
| Đánh dấu | `buildings.is_qa = true`; guard chặn ghi local tự cho phép tòa QA |

## Hành vi

- Từ tòa gốc, người có quyền bấm **Tạo bản sao QA**, nhập tên (mặc định `QA - <tên tòa gốc>`; tên bắt
  buộc chứa "QA"), xác nhận. Một transaction tạo toàn bộ bản sao; lỗi thì không để lại dữ liệu dở.
- Bản sao giữ cùng cấu trúc (phòng, giá, kỳ hóa đơn, số tiền) để test giống thật, nhưng mọi định danh cá
  nhân là giả. Cùng một người thuê thật ánh xạ tới cùng một người thuê giả trong bản sao.
- Không clone: tài khoản portal, liên kết tenant↔user, ảnh/tài liệu giấy tờ, tài liệu hợp đồng đã phát
  hành, email outbox/lịch sử gửi, thông báo/thiết bị push, audit lịch sử, cài đặt thông báo theo tòa.
  Người QA tự cấp tài khoản portal cho người thuê giả bằng luồng hiện có, dùng email của chính họ.
- Phân công: copy phân công người dùng (owner/manager) của tòa gốc sang tòa QA, để cùng người có thể test.
- Tòa QA: tự gửi email hóa đơn luôn tắt; `is_qa` không thể đổi từ true về false. Danh sách tòa hiển thị
  nhãn **QA**.
- Ghi audit `building.qa_cloned` (tòa gốc, tòa QA, người thực hiện, số lượng bản ghi).

## Kiến trúc

- Migration: `buildings.is_qa boolean not null default false`, `buildings.qa_source_building_id uuid null`,
  trigger chặn `is_qa` true→false; RPC `clone_building_for_qa(p_actor, p_source_building, p_name,
  p_idempotency_key)` security definer, chỉ service_role, một transaction.
- Trigger phụ trên các bảng được copy (email/thông báo hóa đơn, tích lũy quỹ, audit tự động…) phải được
  kiểm kê; bản sao không được gửi email/thông báo hay ghi sai sổ sách của tòa gốc.
- `assertTenantFacingWriteAllowed`: cho phép khi tòa có `is_qa = true` (ngoài allowlist env).
- API `POST /api/buildings/[id]/qa-clone` → service (quyền, scope) → repository/RPC. UI trên trang cài đặt
  tòa gốc; nhãn QA trong danh sách/lựa chọn tòa.

## Rủi ro còn lại

Tòa QA nằm trong DB production và xuất hiện trong báo cáo tổng hợp nếu báo cáo gộp nhiều tòa; chưa
lọc trong change này. Chưa có luồng xóa tòa QA.

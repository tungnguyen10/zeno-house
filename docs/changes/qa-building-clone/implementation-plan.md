---
type: Implementation Plan
title: "QA building clone implementation plan"
status: draft
tags: [qa, buildings, implementation]
---

# Kế hoạch: QA building clone

Thiết kế: [design.md](./design.md). Checklist duy nhất.

- [ ] **1** Kiểm kê bảng theo tòa (cấu hình, phòng, đồ đạc, hợp đồng, occupants, người thuê, chỉ số, kỳ,
  hóa đơn, dòng phí, thanh toán, quỹ…) và trigger trên chúng; ghi vào verification.md.
- [ ] **2** Migration `is_qa`/`qa_source_building_id`, trigger khóa, RPC clone nguyên tử có idempotency,
  người thuê giả, ánh xạ ID, tắt email tự gửi, audit; static SQL tests + script verification.
- [ ] **3** Guard cho phép tòa `is_qa`; test.
- [ ] **4** API + service (admin hoặc owner tòa gốc, scope), validator/DTO; test quyền và lỗi.
- [ ] **5** UI: nút + hộp thoại trên cài đặt tòa, nhãn QA; theo UI polish workflow.
- [ ] **6** Xác minh: tests/typecheck/lint/knowledge; apply migration và clone thử trên cloud (người dùng).

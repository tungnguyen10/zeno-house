---
type: Implementation Plan
title: "Tenant portal UX refresh implementation plan"
status: draft
tags: [tenant, portal, ui, ux, implementation]
---

# Kế hoạch: tenant portal UX refresh

Nguồn: [audit.md](./audit.md). Checklist duy nhất. Mã F.. và D.. theo audit.

## Đợt 1 — trong theme hiện có (không cần quyết định design system)

- [ ] **1.1 Tiền và thanh toán:** nút sao chép số tiền (F30); sửa class `portal-type-title` không tồn
  tại bằng vai trò type hiện có (F03, phương án fallback của D11); bỏ chữ số liệu bị mờ bằng opacity (F04);
  QR lớn hơn + nút “Lưu mã QR” giữ thứ tự hiện tại (fallback D6); nội dung chuyển khoản dễ đọc (F32).
- [ ] **1.2 Truy cập:** focus ring rõ, đặc (F02); label/landmark/live region theo audit.
- [ ] **1.3 Điều hướng và chuyển động:** bỏ hiệu ứng slide khi đổi tab gốc (F10); màn tạo yêu cầu có URL
  và nút quay lại (F40); một kiểu xác nhận hủy/xóa (F42); motion chỉ cho sheet/push-pop, tôn trọng
  reduced motion.
- [ ] **1.4 Thời gian và chữ:** cố định múi giờ Việt Nam cho lời chào và formatter (F22, F46); rà chính
  tả tiếng Việt (F61).
- [ ] **1.5 Các phát hiện Med/Low còn lại không cần quyết định design system**, theo bảng audit.
- [ ] **1.6 Xác minh:** test/typecheck/lint; kiểm tra trình duyệt 320/390 px, tablet, desktop, sáng/tối.

## Đợt 2 — cần quyết định design system/sản phẩm (D1–D11)

Chỉ làm các mục người dùng duyệt; mục không duyệt dùng phương án fallback trong audit 4b.

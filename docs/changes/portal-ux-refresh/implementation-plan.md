---
type: Implementation Plan
title: "Tenant portal UX refresh implementation plan"
status: draft
tags: [tenant, portal, ui, ux, implementation]
---

# Kế hoạch: tenant portal UX refresh

Nguồn: [audit.md](./audit.md). Checklist duy nhất. Mã F.. và D.. theo audit.

## Đợt 1 — trong theme hiện có (không cần quyết định design system)

- [x] **1.1 Tiền và thanh toán:** nút sao chép số tiền (F30); sửa class `portal-type-title` không tồn
  tại bằng vai trò type hiện có (F03, phương án fallback của D11); bỏ chữ số liệu bị mờ bằng opacity (F04);
  QR lớn hơn + nút “Lưu mã QR” giữ thứ tự hiện tại (fallback D6) — phần QR **superseded by
  tenant-portal-redesign-v2 (QR removed from the portal)**; nội dung chuyển khoản dễ đọc (F32).
- [x] **1.2 Truy cập:** focus ring rõ, đặc (F02); label/landmark/live region theo audit.
- [x] **1.3 Điều hướng và chuyển động:** bỏ hiệu ứng slide khi đổi tab gốc (F10); màn tạo yêu cầu có URL
  và nút quay lại (F40); một kiểu xác nhận hủy/xóa (F42); motion chỉ cho sheet/push-pop, tôn trọng
  reduced motion.
- [x] **1.4 Thời gian và chữ:** cố định múi giờ Việt Nam cho lời chào và formatter (F22, F46); rà chính
  tả tiếng Việt (F61).
- [x] **1.5 Các phát hiện Med/Low còn lại không cần quyết định design system**, theo bảng audit.
- [x] **1.6 Xác minh:** đã chạy (30/11/2026) vitest toàn bộ (chỉ còn test server chập chờn do timeout, chạy lại
  riêng đều đạt), `npm run typecheck`, `npm run knowledge:check`, ESLint trên file thay đổi (cấu hình ép
  TypeScript vì sandbox EPERM `~/package.json`). Các kiểm tra tay còn mở (trình duyệt 320/390 px, tablet,
  desktop, sáng/tối, focus, đổi tab, soạn yêu cầu, sheet xác nhận, múi giờ) không còn theo dõi ở đây: ma trận duy
  nhất là [tenant-portal-redesign-v2/verification.md](../tenant-portal-redesign-v2/verification.md).

## Đợt 2 — cần quyết định design system/sản phẩm (D1–D11)

Chỉ làm các mục người dùng duyệt; mục không duyệt dùng phương án fallback trong audit 4b.

**Người dùng duyệt ngày 30/11/2026: D1–D11 (tất cả).** Đợt 2 làm sau khi đợt 1 xong, theo cột
Recommendation của audit 4b; cập nhật capability bị ảnh hưởng (`tenant-portal-ui`, `pwa-installability`)
trong cùng thay đổi.

- [x] **2.1 Token và màu:** D1 accent sáng `#0f766e`/hover `#115e59`; D2 kênh `--portal-*-rgb`, map
  `portal.*` trong Tailwind, bỏ cầu nối alias sáng; D10 bỏ vệt màu cạnh thẻ, dùng số tiền + badge theo trạng thái.
- [x] **2.2 Kiểu chữ:** D11 thêm vai trò `portal-type-title` (≈20/28, 600) và dùng ở sổ hóa đơn/chi tiết.
- [x] **2.3 Bố cục và điều hướng:** D3 trang chủ debt-first, danh tính một dòng; D4 ẩn tab bar ở route
  có nút quay lại hoặc khi đang nhập; D9 cài đặt giao diện 3 chế độ trong Tài khoản, bỏ nút header.
- [x] **2.4 Thanh toán:** D6 QR lên đầu (~200 px), Lưu/Chia sẻ mã QR, thông tin chuyển khoản bên dưới.
  **Superseded by tenant-portal-redesign-v2 (QR removed from the portal)**; portal chỉ còn hướng dẫn chuyển khoản dạng văn bản.
- [x] **2.5 PWA và đăng nhập:** D5 splash chỉ khi mở app đã cài lần đầu, fade 150 ms; D8 theme-color theo
  theme, offline shell trung tính theo màu portal, copy đăng nhập trung tính, bỏ link Đăng ký với người thuê.
- [x] **2.6 Liên hệ ban quản lý (D7):** trường SĐT/Zalo liên hệ của tòa (migration bổ sung, cấu hình
  trong cài đặt tòa), API portal trả về, hiển thị ở Phòng và các trạng thái “liên hệ ban quản lý”.
- [x] **2.7 Xác minh** như 1.6 và cập nhật capability. Capability `tenant-portal-ui`, `pwa-installability`,
  `buildings-api`, `buildings-database` đã cập nhật trong các commit 2.1–2.6; trạng thái từng D ở
  [audit mục 6](./audit.md). Đã chạy (01/12/2026): vitest toàn bộ, `npm run typecheck`, `npm run knowledge:check`,
  ESLint (cấu hình workaround) trên file thay đổi. Các kiểm tra tay còn mở và **cổng phát hành** migration
  `20261206090000_building_management_contact.sql` (apply lên cloud, chạy
  `supabase/verification/building_management_contact.sql`, regenerate `app/types/database.types.ts` rồi bỏ type
  cục bộ/`as never`) được theo dõi duy nhất trong
  [tenant-portal-redesign-v2/verification.md](../tenant-portal-redesign-v2/verification.md). Thứ tự deploy code không
  phụ thuộc migration: portal đọc liên hệ bằng truy vấn riêng và coi lỗi “cột không tồn tại” (42703/PGRST204) là
  chưa có liên hệ; trang cài đặt tòa đọc `select *`; chỉ thao tác lưu liên hệ báo lỗi cho tới khi migration được apply.

**Người dùng giao toàn quyền quyết định còn lại (30/11/2026).** Quyết định đã chốt:

- D7: thêm `buildings.management_contact_phone` và `management_contact_zalo` (tùy chọn, owner/manager
  sửa trong cài đặt tòa, validate SĐT Việt Nam); portal chỉ hiện khi có dữ liệu; không dùng SĐT cá nhân
  của người dùng hệ thống. Migration bổ sung, không tự apply lên cloud.
- D4: ẩn tab bar khi route có nút quay lại; khi đang nhập trong form chỉ ẩn trên mobile.
- D9: mặc định “Theo hệ thống” cho người dùng chưa chọn; lựa chọn cũ được giữ.
- Ảnh splash/startup dùng màu accent được tạo lại nếu có tham chiếu màu cũ.

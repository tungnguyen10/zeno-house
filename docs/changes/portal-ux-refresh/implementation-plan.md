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
  QR lớn hơn + nút “Lưu mã QR” giữ thứ tự hiện tại (fallback D6); nội dung chuyển khoản dễ đọc (F32).
- [x] **1.2 Truy cập:** focus ring rõ, đặc (F02); label/landmark/live region theo audit.
- [x] **1.3 Điều hướng và chuyển động:** bỏ hiệu ứng slide khi đổi tab gốc (F10); màn tạo yêu cầu có URL
  và nút quay lại (F40); một kiểu xác nhận hủy/xóa (F42); motion chỉ cho sheet/push-pop, tôn trọng
  reduced motion.
- [x] **1.4 Thời gian và chữ:** cố định múi giờ Việt Nam cho lời chào và formatter (F22, F46); rà chính
  tả tiếng Việt (F61).
- [x] **1.5 Các phát hiện Med/Low còn lại không cần quyết định design system**, theo bảng audit.
- [ ] **1.6 Xác minh:** test/typecheck/lint; kiểm tra trình duyệt 320/390 px, tablet, desktop, sáng/tối.
  Đã chạy (30/11/2026): vitest toàn bộ (chỉ còn test server chập chờn do timeout, chạy lại riêng đều đạt),
  `npm run typecheck`, `npm run knowledge:check`, ESLint trên file thay đổi (cấu hình ép TypeScript vì
  sandbox EPERM `~/package.json`). **Chưa kiểm tra trình duyệt** — cần xem tay:
  - 320/390 px sáng và tối: trang chủ (thẻ phòng gọn, số nợ tô màu), sổ hóa đơn (tiêu đề một dòng, skeleton
    khớp hàng thật, số tháng `text-xl`), chi tiết hóa đơn (QR 208 px, nút “Lưu mã QR”, nút sao chép số tiền,
    nội dung chuyển khoản 16 px), yêu cầu (danh sách dạng hàng, form đối chiếu có ô số tiền/thời gian).
  - Focus bằng bàn phím (tablet/desktop): vòng focus đặc màu accent trên thẻ, hàng hóa đơn, tab bar, header,
    sheet, input; không còn vòng cyan.
  - Đổi tab gốc không có chuyển động; mở chi tiết trượt vào; bật reduced motion chỉ còn mờ dần.
  - Yêu cầu: “Mới” → URL `?compose=1` + nút quay lại header; nút back hệ điều hành đóng form, hỏi xác nhận khi
    có nháp; vào từ “Yêu cầu đối chiếu” rồi “Hủy” về danh sách, back tiếp về hóa đơn.
  - Sheet xác nhận (bỏ nháp, bỏ thay đổi, mật khẩu, xóa tài liệu): nút an toàn chính và đứng trước; kéo/vuốt
    nhanh tiêu đề sheet để đóng; nút Đóng vẫn bấm được.
  - Lưu mã QR trên iOS standalone và Android (share sheet/tải xuống), kéo để làm mới hiện “Đã cập nhật”.
  - Theme sáng: tải lại trang không còn nháy nền tối; splash chỉ hiện khi bootstrap đang chờ và mờ dần.
  - Hồ sơ: các trường là hàng chia vạch, ảnh CCCD nằm trong mục Giấy tờ tùy thân, mở ảnh cỡ lớn.
  - Thời gian thông báo/hóa đơn khớp giờ Việt Nam ngay từ SSR (không nhảy giờ sau hydrate).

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
- [x] **2.5 PWA và đăng nhập:** D5 splash chỉ khi mở app đã cài lần đầu, fade 150 ms; D8 theme-color theo
  theme, offline shell trung tính theo màu portal, copy đăng nhập trung tính, bỏ link Đăng ký với người thuê.
- [x] **2.6 Liên hệ ban quản lý (D7):** trường SĐT/Zalo liên hệ của tòa (migration bổ sung, cấu hình
  trong cài đặt tòa), API portal trả về, hiển thị ở Phòng và các trạng thái “liên hệ ban quản lý”.
- [ ] **2.7 Xác minh** như 1.6 và cập nhật capability. Capability `tenant-portal-ui`, `pwa-installability`,
  `buildings-api`, `buildings-database` đã cập nhật trong các commit 2.1–2.6; trạng thái từng D ở
  [audit mục 6](./audit.md). Đã chạy (01/12/2026): vitest toàn bộ, `npm run typecheck`, `npm run knowledge:check`,
  ESLint (cấu hình workaround) trên file thay đổi. **Còn lại — kiểm tra tay:**
  - **Cổng phát hành (release gate) — migration `20261206090000_building_management_contact.sql`:** (1) apply lên
    cloud; (2) chạy `supabase/verification/building_management_contact.sql` (phải không raise); (3) regenerate
    `app/types/database.types.ts` rồi bỏ type cục bộ/`as never`. Thứ tự deploy code không còn phụ thuộc migration:
    portal đọc liên hệ bằng truy vấn riêng và coi lỗi “cột không tồn tại” (42703/PGRST204) là chưa có liên hệ;
    trang cài đặt tòa đọc `select *`. Chỉ có thao tác lưu liên hệ báo lỗi cho tới khi migration được apply.
  - 320/390 px, tablet, desktop × sáng/tối/“Theo hệ thống” (đổi theme của OS khi đang mở): trang chủ (dòng danh
    tính một dòng, cắt chữ ở 320 px, link sang Phòng; công nợ ngay dưới; opt-in thông báo ở cuối), sổ hóa đơn
    (số tháng `portal-type-title`), chi tiết hóa đơn (số tiền tô màu, không còn vệt cạnh thẻ), badge
    partial/đang xử lý đọc rõ trên nền sáng.
  - Accent sáng mới trên nút chính, link “Xem tất cả”, badge, chip người ở cùng, số chưa đọc; không còn chỗ nào
    hiển thị màu nền/chữ lệch theme (alias cũ) — đặc biệt bottom sheet, toast, install/update prompt trên dashboard.
  - Tab bar: biến mất ở chi tiết hóa đơn, thông báo chi tiết, sửa hồ sơ, đổi mật khẩu, soạn yêu cầu; còn ở danh
    sách thông báo; chạm vào ô nhập ở tab gốc trên điện thoại ẩn tab bar, đóng bàn phím hiện lại; không nhảy
    giao diện khi chuyển focus giữa hai ô; thanh lưu của Sửa thông tin nằm trên vạch home.
  - Tài khoản › Hiển thị: ba lựa chọn, đổi ngay, tải lại vẫn giữ; người dùng cũ chọn Sáng vẫn sáng; vòng focus
    bàn phím thấy rõ trên ô đang chọn.
  - Thanh toán: QR đầu tiên (~208 px), nút “Lưu hoặc chia sẻ mã QR” mở share sheet (iOS standalone: “Lưu hình
    ảnh” vào Ảnh; Android: lưu/chia sẻ), trình duyệt không hỗ trợ: “Lưu mã QR” tải xuống; QR lỗi → dòng thông báo
    gọn; ≥ 640 px QR bên trái.
  - PWA: mở app đã cài lần đầu (iOS/Android) — ảnh khởi động → nội dung. Vì SSR đã có bootstrap, splash portal
    **thường không hiện**; chỉ hiện (rồi mờ 150 ms) nếu dữ liệu còn chờ sau hydrate (ví dụ mạng chậm làm SSR lỗi).
    Tab trình duyệt và sau đăng nhập không có splash; thanh trạng thái/Android task switcher màu navy theo theme
    (manifest `#1e3a5f` dùng chung nên app dashboard đã cài cũng thấy màu navy ở splash Android/thanh trước tải —
    đã chấp nhận theo D8);
    tắt mạng mở trang mới → `/offline` theo màu canvas sáng/tối của hệ thống.
  - Đăng nhập: form email trước Google; từ `/login?redirect=/portal…` và trên máy đã mở portal không còn
    “Đăng ký” (vẫn vào được `/register` trực tiếp); máy mới vẫn có; dòng “Đăng ký” không làm trang nhảy khi hiện.
  - Liên hệ ban quản lý: owner và manager được phân công sửa ở Cài đặt tòa › Nâng cao › Liên hệ cho người thuê
    (số sai báo lỗi tại ô, `+84…` lưu thành `0…`); manager tòa khác bị chặn; Phòng hiện “Gọi ban quản lý”/“Nhắn
    Zalo” (mở `tel:` và zalo.me) chỉ khi có số; hóa đơn thiếu thông tin chuyển khoản và thông báo hóa đơn không
    còn khả dụng hiện cùng liên hệ.

**Người dùng giao toàn quyền quyết định còn lại (30/11/2026).** Quyết định đã chốt:

- D7: thêm `buildings.management_contact_phone` và `management_contact_zalo` (tùy chọn, owner/manager
  sửa trong cài đặt tòa, validate SĐT Việt Nam); portal chỉ hiện khi có dữ liệu; không dùng SĐT cá nhân
  của người dùng hệ thống. Migration bổ sung, không tự apply lên cloud.
- D4: ẩn tab bar khi route có nút quay lại; khi đang nhập trong form chỉ ẩn trên mobile.
- D9: mặc định “Theo hệ thống” cho người dùng chưa chọn; lựa chọn cũ được giữ.
- Ảnh splash/startup dùng màu accent được tạo lại nếu có tham chiếu màu cũ.

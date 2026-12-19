---
type: Verification
title: "E2E QA harness verification"
status: draft
tags: [testing, verification]
---

# E2E QA harness — xác minh

## Task 1–2: khung, tài khoản test, smoke đăng nhập (19/12/2026)

| Kiểm tra | Kết quả |
|---|---|
| Hàm an toàn (`tests/scripts/e2e-safety.test.ts`) | 14/14 pass |
| `npm run e2e:admin-login` (chủ dự án tự đăng nhập; kiểm tra vai trò admin) | Pass; phiên lưu quyền `600`, bị xoá sau provision |
| `npm run e2e:provision` | Toà QA "QA - Nguyen Thanh Tung"; hợp đồng có người ở ghép ở phòng QA903; tạo quản lý chỉ có quyền toà QA, người thuê chính và người ở ghép; mật khẩu chỉ nằm trong `.env.e2e.local` (`600`) |
| Chạy lại `npm run e2e:provision` | "Đủ ba tài khoản E2E, không cần phiên admin" |
| `npm run e2e -- tests/e2e/smoke` | 3/3 pass, ba lần liên tiếp; quản lý chỉ thấy đúng toà QA |

**Lỗi gặp khi chạy thật và cách sửa:**

1. Người thuê chính không nằm trong danh sách người ở mà là `contract.tenantId`; bộ chọn hợp đồng đã sửa.
2. Toà QA bị ẩn thì danh sách hợp đồng trả về rỗng; provision giờ dừng sớm và báo rõ.
3. Toà QA ban đầu không có người ở ghép; chủ dự án thêm phòng QA903.
4. Context của người thuê kế thừa phiên admin của project; giờ dùng phiên trống.
5. Bấm trước khi Vue hydrate làm form gửi kiểu HTML và tải lại `/login`; `/login` còn tự điều hướng vài lần sau khi tải. Đăng nhập giờ chờ hydrate và mạng yên, và thử lại tối đa ba lần.
6. Dev server dịch trang lần đầu lâu; giới hạn mỗi test của project `qa` là 2 phút.
7. Mật khẩu tạm được lưu trước bước đặt mật khẩu, nên lỗi ở bước này không cần phiên admin mới.

## Task 3: P07-2 phiên A→B→A (19/12/2026)

`tests/e2e/p07-session.spec.ts`: người thuê chính đăng nhập, xem portal, đăng xuất trong app; người ở
ghép đăng nhập trên cùng SPA (không tải lại trang), rồi quay lại người thuê chính. Kiểm tra chữ trên
trang, payload Nuxt, `localStorage`, `sessionStorage` và Cache Storage không còn dữ liệu riêng
(mã, CCCD, địa chỉ, ngày sinh, số khẩn cấp) của người trước. Tên không dùng làm dấu vì người ở cùng
phòng được thấy tên nhau.

- Pass hai lần (43–48 giây).
- Đối chứng: dữ liệu riêng của mỗi người có mặt trong phiên của chính họ.
- Phá thử: cài dữ liệu của A vào `localStorage` trước khi đăng xuất → test đỏ đúng thông báo; đã gỡ.
- **Thu hồi người ở ghép** (`tests/e2e/p07-revocation.spec.ts`): người ở ghép đăng nhập; admin test tắt
  tài khoản ở phiên khác; request kế tiếp của phiên đang mở bị chặn (trước đó đọc được hồ sơ); cuối
  test luôn bật lại và người ở ghép đăng nhập lại được. Pass.

## Tài khoản admin test (19/12/2026)

Chủ dự án chọn tài khoản admin riêng cho test. App cố ý không cho tạo admin, nên chủ dự án tạo
`zeno-e2e-admin@example.com` trên Supabase và gán `role = admin` bằng SQL. Hai lỗi lúc dựng:
mật khẩu trong file và trên Supabase lệch nhau ("Invalid login credentials"), rồi thiếu `role`
(đăng nhập vào `/auth/pending`, API trả 404). Sau khi sửa: smoke 4/4 pass (admin, quản lý, người
thuê chính, người ở ghép).

## Task 6: smoke production chỉ đọc (19/12/2026)

`npm run e2e:smoke` trên `https://home.zenocorp.vn` (v1.1.3): trang đăng nhập có form; trang chủ và
`sitemap.xml` trả 200; `/api/users/me`, `/api/buildings`, `/api/tenant/me`, `/api/invoices` từ chối
khi chưa đăng nhập. 3/3 pass. Không đăng nhập, không ghi.

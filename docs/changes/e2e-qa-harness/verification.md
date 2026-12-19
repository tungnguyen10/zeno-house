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

## Task 4: R-008 và W5b-3 (19/12/2026)

**R-008** (`tests/e2e/r008-quick-create.spec.ts`, chạy thường xuyên): hai tab cùng mở trang tạo hợp
đồng cho một phòng trống của toà QA, cùng tạo nhanh một khách cùng tên và số điện thoại. Tab 1 tạo
được; tab 2 hiện "Đã có khách với Số điện thoại này" kèm nút "Dùng khách này"; API chỉ có một khách
với số đó. Không tạo hợp đồng; khách test được xoá (có lý do) sau mỗi lần chạy. Pass.

**Màn Done, DOCX, 375/768 px** (`tests/e2e/w5b3-move-in-done.spec.ts`, chỉ chạy khi
`E2E_ALLOW_PERMANENT=1` vì để lại phòng, hợp đồng và DOCX không xoá được): tạo phòng `E2E-<mã>`,
tạo nhanh khách có đủ giấy tờ giả, cọc một phần 1.000.000/3.000.000, chỉ số bàn giao, "Tạo & xuất
DOCX". Màn Done: cọc "Cần làm" với liên kết `#payments`; DOCX đã xuất và tải về được (`.docx`,
> 1 KB); "Cấp tài khoản" với `?provision=` mở đúng hộp thoại; bàn giao "Đã xong". Không tràn ngang ở
375 và 768 px (ảnh đính kèm trong báo cáo Playwright). Pass.

**Lỗi tìm thấy (đã sửa ở PR #60, 19/12/2026):** nút "Tạo & xuất DOCX" hiện cả khi kết quả kiểm tra đủ dữ liệu DOCX chưa
về hoặc bị lỗi (`docReadiness?.ready !== false` cho `null` đi qua), nhưng `create(true)` chỉ xuất khi
`docReadiness?.ready` là `true`. Bấm sớm thì hợp đồng được tạo mà không xuất DOCX và không có thông
báo. Tái hiện ba lần (hợp đồng 0004–0006 của toà QA); khi chờ kết quả kiểm tra thì DOCX được xuất
(0007, 0008).

**Dữ liệu để lại trong toà QA:** năm phòng `E2E-*` có hợp đồng đang hiệu lực (sinh ra khi dựng test);
phòng và khách không có hợp đồng đã xoá.

**Panel ngoại lệ của kỳ nháp** (`tests/e2e/w5b3-billing-exceptions.spec.ts`, chỉ đọc, chạy bằng
admin test): mở kỳ đang nháp của toà QA (2026-12, 43 lỗi chặn). Panel "Cần xử lý trước khi phát
hành" hiển thị; lỗi chặn đứng trước cảnh báo; mỗi dòng có đúng một hành động; nhãn là chữ cho người
đọc, không có mã lỗi dạng `ABC_DEF`. Ở 375 px, bấm "Nhập chỉ số" đầu tiên đưa con trỏ vào ô nhập và ô
đó nằm trong màn hình; không tràn ngang. Không lưu gì. Pass.

**Xuất Excel phạm vi QA** (`tests/e2e/w5b3-excel-export.spec.ts`, admin test): báo cáo vận hành
tháng 11/2026 của toà QA với phạm vi QA, "Thêm hành động" → "Xuất Excel"; file `.xlsx` đọc được,
ô A1 có hậu tố "DỮ LIỆU QA". Pass.

## Task 5: P07-1 phía server (19/12/2026)

**Đăng ký thiết bị** (`tests/e2e/p07-push.spec.ts`, chạy thường xuyên): người thuê chính và người ở
ghép, mỗi người một phiên riêng, đăng ký một thiết bị giả (endpoint `fcm.googleapis.com` không trỏ
tới trình duyệt nào). Mỗi người thấy số thiết bị tăng đúng 1; đăng ký lại cùng thiết bị không tăng
thêm; người ở ghép gỡ thiết bị của người thuê chính thì không có tác dụng; endpoint ngoài danh sách
dịch vụ push bị từ chối (422). Cuối test gỡ cả hai thiết bị, số thiết bị trở về như trước. Pass.

**Vì sao không đăng ký bằng trình duyệt thật:** trên `https://localhost` (chứng chỉ tự ký) Chromium
coi trang không đủ an toàn: quyền thông báo luôn `denied` dù đã cấp, và không có service worker. Ngoài
ra app local chưa có khoá VAPID công khai. Đăng ký bằng trình duyệt và banner thật vẫn cần điện thoại.

**Thông báo trong hộp thư khi phát hành hoá đơn** (cùng file, test thứ hai): chỉ chạy khi
`E2E_ALLOW_PERMANENT=1` và `E2E_PUSH_PILOT=1`, vì phát hành một hoá đơn thật trong toà QA. **Chưa
chạy.** Cần trước:
1. Bật thông báo hoá đơn cho toà QA (`building_tenant_notification_settings.invoice_notifications_enabled`).
   App chưa có màn hình hay API cho cài đặt này; chỉ bật bằng SQL.
2. Hợp đồng QA903 phát hành được: preview (chỉ đọc) hiện báo "Thiếu chỉ số điện kỳ này", "Thiếu chỉ
   số nước kỳ này" cho kỳ 2026-12.

## Review toàn nhánh (19/12/2026)

Reviewer độc lập (model mạnh nhất) soát 19 commit. Đã sửa:

- **Nghiêm trọng: mật khẩu test nằm trong báo cáo HTML.** Playwright đặt giá trị `fill()` vào tiêu đề
  bước, báo cáo giữ cả bước của test pass, nên mỗi lần đăng nhập để lại mật khẩu (kể cả admin test)
  trong `playwright-report/` trên máy. Báo cáo chưa bao giờ được commit hay chia sẻ (thư mục bị
  `.gitignore`), đã xoá. Sửa: đặt mật khẩu qua DOM; trace tắt cho mọi project; unit test chặn tái
  phạm (đỏ trước khi sửa, xanh sau). Kiểm tra báo cáo mới: chỉ còn bước điền email.
- Chặn ghi không phủ mọi service: ghi lại giới hạn trong thiết kế §2; thêm `expectQaBuilding` cho mọi
  spec đụng toà QA; test thu hồi xác nhận đúng tài khoản test trước khi tắt và khôi phục đúng trạng
  thái cũ, báo lỗi rõ nếu khôi phục thất bại.
- Server dùng lại có thể đang ở môi trường production: Playwright giờ luôn tự khởi động server với môi
  trường ép là `e2e-local`; spec ghi dữ liệu từ chối `E2E_SKIP_WEBSERVER` (unit test đỏ → xanh).
- Test hộp thư P07-1 từng chấp nhận thông báo cũ: giờ chỉ tính thông báo mới xuất hiện sau khi phát
  hành, và cả hai người phải nhận cùng một hoá đơn của đúng kỳ.
- `openPortal` có thể lỡ phản hồi bootstrap: chờ được đăng ký trước khi đăng nhập.
- Test thiết bị P07-1 đóng các phiên và dọn cả endpoint bị từ chối.

Sau khi sửa: unit 17/17 cho bộ an toàn, E2E 10 pass + 2 bỏ qua (cần bật tay), smoke production 3/3.
Các điểm nhỏ còn lại ghi trong báo cáo cho chủ dự án.

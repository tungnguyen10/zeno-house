---
type: Design
title: "E2E QA harness"
status: draft
tags: [testing, security, deployment, design]
---

# Thiết kế: Playwright E2E trên toà QA

Ngày lập: **19/12/2026**. Chủ dự án đã duyệt cài `@playwright/test` và Chromium cùng ngày.

## 1. Mục tiêu

Kiểm tra tự động, lặp lại được, những luồng mà trước đây cần hai thiết bị thật:

| Mục V2 | Kiểm tra |
|---|---|
| P07-2 | Phiên A→B→A trên cùng "máy": sau khi A đăng xuất và B đăng nhập, không còn dữ liệu của A trong trang, bộ nhớ hay cache; quay lại A thì đúng dữ liệu A. |
| P07-2 | Thu hồi người ở ghép: quản lý thu hồi ở phiên 1, phiên 2 của người ở ghép bị chặn ở request kế tiếp. |
| R-008 | Tạo nhanh cùng lúc từ hai tab không tạo bản ghi trùng. |
| W5b-3 | Màn Done, tải DOCX, panel ngoại lệ của hoá đơn nháp, tải Excel, giao diện ở 375 và 768 px (kèm ảnh chụp). |
| P07-1 (phía server) | Người thuê chính và người ở ghép đăng ký push, phát hành hoá đơn ở toà QA tạo bản ghi gửi cho cả hai. Banner thật trên điện thoại vẫn do chủ dự án xem bằng một máy. |

**Ngoài phạm vi:** chạy trong CI; test ghi trên bản production Vercel; banner push thật; kiểm tra
trợ năng bằng trình đọc màn hình.

## 2. Cách chạy và vì sao an toàn

- App chạy local (`https://localhost:3000`), trỏ vào DB production như hiện nay. Ở local, chặn ghi
  chỉ cho ghi vào toà `is_qa = true` và đóng chặn khi không tra được
  ([local-setup](../../development/local-setup.md)). **Giới hạn (review 19/12/2026):** chặn ghi chỉ
  có ở các service toà nhà, phòng, kho, dịch vụ, báo cáo, phát hành hoá đơn, trả phòng và thông báo.
  Các service khách thuê, tài khoản khách thuê, hợp đồng, người dùng, tài liệu hợp đồng, phiếu thu và
  chỉ số **không có** chặn ghi; với các thao tác đó, an toàn dựa vào các kiểm tra trong bộ test dưới đây.
- Playwright luôn tự khởi động app local (`reuseExistingServer: false`) với
  `NUXT_DEPLOYMENT_ENV=e2e-local` và `VERCEL_ENV` rỗng; biến này thắng file `.env`, nên chặn ghi luôn
  bật. Cổng 3000 đang bận thì lần chạy dừng thay vì dùng một server không rõ môi trường. Spec ghi dữ
  liệu từ chối chạy khi đặt `E2E_SKIP_WEBSERVER`.
- Trong bộ test: mọi spec ghi dữ liệu dừng nếu `baseURL` không phải `localhost`; spec đụng toà QA
  đọc lại toà qua API và dừng nếu toà đó không phải toà QA hoặc đang ẩn (`expectQaBuilding`); test
  thu hồi chỉ tắt tài khoản sau khi xác nhận tenant đó đúng là người ở ghép test (cùng mã hồ sơ, cùng
  email test), rồi khôi phục đúng trạng thái ban đầu.
- Mật khẩu không vào báo cáo: mật khẩu được đặt qua DOM thay vì `fill()` (Playwright ghi giá trị
  `fill()` vào tiêu đề bước, báo cáo HTML giữ cả bước của test pass); trace tắt cho mọi project. Một
  unit test chặn việc truyền mật khẩu vào `fill`/`type`/`pressSequentially`.
- Bản production chỉ nhận các bài **smoke chỉ đọc** (project riêng `prod-smoke`), phục vụ phần
  sign-off còn lại của P10-3.
- Đã có backup hằng đêm và tập khôi phục PASS, nên nếu có sự cố vẫn khôi phục được.

## 3. Tài khoản test

Ba tài khoản, email giả dạng `zeno-e2e-<vai trò>@example.com`:

| Vai trò | Tạo bằng | Quyền |
|---|---|---|
| Quản lý | `POST /api/users` (`role: manager`, `building_ids` = toà QA) | Chỉ toà QA |
| Người thuê chính | `POST /api/tenants/:id/account`, rồi đổi mật khẩu lần đầu qua `POST /api/auth/tenant-onboarding/password` | Hợp đồng đang hiệu lực ở toà QA |
| Người ở ghép | Như trên, cho một người ở ghép của cùng hợp đồng | Như trên |

Tạo bằng chính API của app (có kiểm tra quyền và ghi audit), không ghi thẳng vào DB bằng service key.

**Quy trình một lần:**

1. `npm run e2e:admin-login` mở Chromium có giao diện tới trang đăng nhập local. Chủ dự án tự
   đăng nhập bằng tài khoản admin; phiên được lưu ở `tests/e2e/.auth/admin.json` (không lên git,
   quyền `600`).
2. `npm run e2e:provision` dùng phiên đó để tìm toà QA (dừng nếu không có đúng một toà `is_qa`,
   hoặc `E2E_QA_BUILDING_ID` không trỏ tới toà `is_qa`), chọn một hợp đồng đang hiệu lực có người
   ở ghép, tạo ba tài khoản với mật khẩu ngẫu nhiên, ghi vào `.env.e2e.local` (không lên git,
   quyền `600`), rồi **xoá file phiên admin**. Script chỉ in email và vai trò, không in mật khẩu.
3. Chạy lại script thì bỏ qua tài khoản đã có; `--rotate` đặt lại mật khẩu.

Phiên admin chỉ dùng một lần để tạo tài khoản.

**Quyết định 19/12/2026 của chủ dự án:** thêm tài khoản admin dành riêng cho test
(`zeno-e2e-admin@example.com`) để các bài cần quyền admin (thu hồi tài khoản người thuê, báo cáo và
Excel ở phạm vi QA) chạy không cần người. Chủ dự án đã được báo rủi ro: đây là admin toàn cục của
production, lộ `.env.e2e.local` là lộ quyền vào mọi toà thật. Giảm thiểu:

- Mật khẩu ngẫu nhiên, chỉ nằm trong `.env.e2e.local` quyền `600`, không lên git, không in ra log.
- Project `qa` tắt trace (trace ghi lại giá trị đã điền, kể cả mật khẩu).
- Mọi spec dừng nếu không chạy trên `localhost`; ở local, chặn ghi chỉ cho ghi vào toà QA.
- Các bài không cần quyền admin vẫn chạy bằng tài khoản quản lý chỉ có quyền ở toà QA.
- Gỡ quyền: xoá tài khoản này trong Supabase (Authentication → Users).

App cố ý không cho vai trò nào tạo admin (`users.create.admin`; admin được tạo ngoài app), nên
`e2e:provision` không tạo tài khoản này. Chủ dự án tạo một lần:

1. Supabase Dashboard → Authentication → Users → **Add user** → **Create new user**: email
   `zeno-e2e-admin@example.com`, mật khẩu ngẫu nhiên từ trình quản lý mật khẩu, bật **Auto Confirm User**.
2. SQL Editor: `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb where email = 'zeno-e2e-admin@example.com';`
3. Thêm vào `.env.e2e.local` hai dòng `E2E_ADMIN_EMAIL=zeno-e2e-admin@example.com` và
   `E2E_ADMIN_PASSWORD=<mật khẩu>` (sửa bằng trình soạn thảo ngoài VS Code hoặc lệnh shell, không
   bôi đen trong VS Code).

## 4. Cấu trúc

- `playwright.config.ts`: project `qa` (Chromium, `ignoreHTTPSErrors`, `baseURL`
  `https://localhost:3000`, `webServer: npm run dev` không dùng lại server có sẵn), project
  `prod-smoke` (chỉ đọc). Trace tắt; ảnh chỉ lưu khi test lỗi.
- `tests/e2e/**`: spec và fixture đăng nhập theo vai trò, nạp từ `.env.e2e.local`.
- `scripts/e2e/`: `admin-login` và `provision`.
- Vitest loại `tests/e2e/**`; `.gitignore` thêm `tests/e2e/.auth/`, `test-results/`,
  `playwright-report/`.
- Lệnh: `npm run e2e` (project `qa`), `npm run e2e:smoke` (production, chỉ đọc).

## 5. Dữ liệu test

- Bản ghi mới mang hậu tố `e2e-<mã lần chạy>` để các lần chạy không đụng nhau.
- Không xoá dữ liệu tài chính đã phát hành; toà QA bẩn thì clone lại bằng tính năng
  [QA building clone](../qa-building-clone/index.md).
- Ảnh và trace có thể chứa dữ liệu toà QA (người thuê giả); vẫn không đưa lên git.

## 6. Thứ tự triển khai

1. Khung: config, lệnh, script tạo tài khoản, fixture đăng nhập, smoke đăng nhập ba vai trò.
2. P07-2: phiên A→B→A và thu hồi người ở ghép.
3. R-008 và W5b-3.
4. P07-1 phía server.
5. `prod-smoke` chỉ đọc cho P10-3.

Mỗi bước ghi kết quả vào `verification.md` của change này và cập nhật mục tương ứng của V2.

## 7. Quyết định của tôi (chủ dự án xem lại)

- Dùng tài khoản quản lý cho test, không dùng admin: lộ phiên test thì chỉ ảnh hưởng toà QA.
- Email `@example.com`: tên miền dành riêng, không ai nhận thư. Supabase không gửi email xác nhận
  vì tài khoản tạo bằng `email_confirm: true`.
- Không chạy trong CI: cần mật khẩu test và chạm DB production.

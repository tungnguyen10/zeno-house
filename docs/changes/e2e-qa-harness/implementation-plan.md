---
type: Implementation Plan
title: "E2E QA harness — kế hoạch triển khai"
status: draft
tags: [testing, security, plan]
---

# E2E QA harness — kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bộ Playwright chạy trên app local, chỉ ghi vào toà QA, thay các bước hai thiết bị của Wave 6.

**Architecture:** `playwright.config.ts` với các project `admin-login`, `provision`, `qa`, `prod-smoke`.
Logic an toàn và chọn dữ liệu là hàm thuần trong `tests/e2e/support/`, có test Vitest. Tài khoản
test được tạo qua API của app bằng phiên admin dùng một lần.

**Tech Stack:** `@playwright/test` 1.66, Chromium, Nuxt 4 dev server HTTPS, Vitest.

**Spec:** [design.md](./design.md)

## Global Constraints

- `baseURL` của project ghi dữ liệu là `https://localhost:3000`; spec ghi dừng nếu host không phải `localhost`.
- Chỉ dùng toà có `isQa === true`; nếu không có đúng một toà QA và không có `E2E_QA_BUILDING_ID` hợp lệ thì dừng.
- Email test: `zeno-e2e-manager@example.com`, `zeno-e2e-primary@example.com`, `zeno-e2e-roommate@example.com`.
- Mật khẩu ngẫu nhiên 24 ký tự (8–72 theo `passwordSchema`), chỉ ghi vào `.env.e2e.local` quyền `600`; không in ra log.
- `tests/e2e/.auth/` (quyền `600`), `test-results/`, `playwright-report/`, `.env.e2e.local` không lên git.
- Phiên admin bị xoá ngay sau khi provision chạy xong, kể cả khi lỗi.
- Không chạy E2E trong CI; Vitest không chạy `tests/e2e/**`.
- Chữ tiếng Việt trong code có dấu đầy đủ.

## Review Focus

- Phiên admin hết hạn hoặc không phải admin → provision dừng với thông báo rõ, không tạo nửa chừng.
- Chạy provision lần hai → bỏ qua tài khoản đã có, không đè `.env.e2e.local` làm mất mật khẩu cũ (gộp theo khoá).
- `E2E_QA_BUILDING_ID` trỏ tới toà thật → dừng trước mọi request ghi.
- Toà QA không có hợp đồng đang hiệu lực có người ở ghép → dừng, nói cần dữ liệu gì.
- `.env.e2e.local` thiếu biến khi chạy `npm run e2e` → fixture báo thiếu biến nào và cách tạo.

---

### Task 1: Khung Playwright và hàm an toàn

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/support/safety.ts`, `tests/e2e/support/env.ts`
- Create: `tests/scripts/e2e-safety.test.ts`
- Modify: `vitest.config.ts` (exclude `tests/e2e/**`), `.gitignore`, `package.json` (scripts)

**Interfaces — Produces:**
- `assertLocalBaseUrl(url: string): void` — ném lỗi nếu hostname khác `localhost`/`127.0.0.1`.
- `pickQaBuilding(buildings: {id: string, name: string, isQa: boolean}[], overrideId?: string): {id, name}` — override phải tồn tại và `isQa`; không override thì cần đúng một toà QA.
- `pickContractWithRoommate(contracts: {id: string}[], occupants: Record<string, {tenantId: string, role: 'primary'|'roommate', moveOutDate: string|null}[]>): {contractId, primaryTenantId, roommateTenantId}` — chọn hợp đồng đầu tiên có một `primary` và ít nhất một `roommate` chưa dọn đi.
- `E2E_ACCOUNTS`: `{ manager, primary, roommate }` → email cố định ở Global Constraints.
- `generatePassword(): string` — 24 ký tự từ `crypto.randomBytes`, base64url.
- `mergeEnvFile(existing: string, values: Record<string,string>): string` — giữ khoá cũ, ghi đè khoá được truyền, một dòng `KEY=value`.
- `readE2eEnv(keys: string[]): Record<string,string>` (env.ts) — nạp `.env.e2e.local`, ném lỗi liệt kê khoá thiếu và nhắc `npm run e2e:provision`.

- [x] Viết test Vitest cho từng hàm: host `https://zeno-house.vercel.app` bị chặn, `https://localhost:3000` qua; override trỏ toà `isQa: false` bị chặn; 0 hoặc 2 toà QA bị chặn; hợp đồng chỉ có primary bị bỏ qua, roommate đã dọn đi bị bỏ qua; mật khẩu dài 24 và hai lần gọi khác nhau; `mergeEnvFile` giữ khoá cũ; `readE2eEnv` báo đúng khoá thiếu.
- [x] Chạy `npx vitest run tests/scripts/e2e-safety.test.ts` → FAIL (chưa có module).
- [x] Viết các hàm; config Playwright (projects ở mục Architecture, `ignoreHTTPSErrors`, `webServer: { command: 'npm run dev', url: 'https://localhost:3000', reuseExistingServer: true, ignoreHTTPSErrors: true, timeout: 180000 }` chỉ cho `qa`/`provision`/`admin-login`, trace/screenshot `retain-on-failure`, `workers: 1`); scripts `e2e`, `e2e:admin-login`, `e2e:provision`, `e2e:smoke`; exclude và gitignore.
- [x] Chạy lại test → PASS; `npx playwright test --list` liệt kê được projects; `npm run lint`, `npm run typecheck`.
- [x] Commit `test(e2e): add Playwright harness and safety helpers`.

### Task 2: Đăng nhập admin một lần và tạo tài khoản test

**Files:** Create `tests/e2e/setup/admin-login.setup.ts`, `tests/e2e/setup/provision.setup.ts`, `tests/e2e/support/auth.ts`

**Interfaces — Produces:** `loginViaUi(page, email, password): Promise<void>` (điền form `/login`: ô `type=email`, ô mật khẩu, nút "Đăng nhập"; chờ rời `/login`); `storageStatePath(role: 'manager'|'primary'|'roommate'|'admin'): string` dưới `tests/e2e/.auth/`.

- [x] `admin-login`: mở `/login` ở chế độ có giao diện, chờ tối đa 5 phút tới khi URL rời `/login`, lưu storage state admin với quyền `600`.
- [x] `provision` (dùng state admin; luôn xoá state admin trong `finally`): `GET /api/users/me` phải là admin; `GET /api/buildings` → `pickQaBuilding`; `GET /api/contracts?building_id=&status=active` + `GET /api/contracts/:id/occupants` → `pickContractWithRoommate`; quản lý: `POST /api/users` `{ email, password, full_name: 'E2E Quản lý', role: 'manager', building_ids: [qa] }` (409 → bỏ qua); mỗi người thuê: `POST /api/tenants/:id/account` `{ email }` lấy `tempPassword` (409 → bỏ qua), đăng nhập UI bằng mật khẩu tạm trong context mới rồi `POST /api/auth/tenant-onboarding/password` `{ password }`; gộp vào `.env.e2e.local` các khoá `E2E_QA_BUILDING_ID`, `E2E_CONTRACT_ID`, `E2E_{MANAGER,PRIMARY,ROOMMATE}_{EMAIL,PASSWORD}`; in email/vai trò/trạng thái (tạo mới/đã có).
- [x] `tests/e2e/smoke/login.spec.ts` (project `qa`): ba vai trò đăng nhập được; quản lý thấy toà QA; người thuê vào `/portal`.
- [x] Commit; **dừng, chủ dự án chạy `npm run e2e:admin-login`**, rồi chạy `npm run e2e:provision` và smoke; ghi kết quả vào `verification.md`.

### Task 3: P07-2 phiên và thu hồi

**Files:** `tests/e2e/p07-session.spec.ts`

- [x] A→B→A trong cùng context: đăng nhập người thuê chính, đọc tên/hợp đồng trong portal; đăng xuất; đăng nhập người ở ghép; khẳng định trang, `localStorage`, `sessionStorage` và cache của service worker không chứa tên người thuê chính; đăng xuất; đăng nhập lại người thuê chính thấy đúng dữ liệu.
- [x] Thu hồi: context 1 quản lý, context 2 người ở ghép đang ở portal; quản lý tắt tài khoản người ở ghép (`PATCH /api/tenants/:id/account` `{status:'disabled'}` qua UI nếu có); context 2 tải lại hoặc gọi API → bị đưa về `/login` hoặc 401/403; cuối test bật lại `active`.
- [x] Chạy đỏ trước khi selector đúng, chạy xanh; commit; cập nhật P07-2 trong V2.

### Task 4: R-008 và W5b-3

**Files:** `tests/e2e/r008-quick-create.spec.ts`, `tests/e2e/w5b3-*.spec.ts`

- [x] R-008: hai tab cùng context quản lý, gửi tạo nhanh cùng lúc với cùng dữ liệu hậu tố `e2e-<runId>`; khẳng định chỉ một bản ghi được tạo, tab còn lại nhận thông báo trùng.
- [x] W5b-3: màn Done hiện sau luồng move-in; tải DOCX (`download.suggestedFilename()` đuôi `.docx`, kích thước > 0); panel ngoại lệ của hoá đơn nháp hiển thị; tải Excel (`.xlsx`, > 0); ảnh chụp ở 375 và 768 px cho các màn trên, không có tràn ngang (`scrollWidth <= clientWidth`).
- [x] Commit; cập nhật W5b-3 và R-008 trong V2.

### Task 5: P07-1 phía server

**Files:** `tests/e2e/p07-push.spec.ts`

- [x] (phần đăng ký thiết bị; phần phát hành chờ bật thông báo hoá đơn cho toà QA và chỉ số QA903, xem verification) Người thuê chính và người ở ghép đăng ký push trong hai context (cấp quyền `notifications`); khẳng định `GET /api/tenant/push-subscriptions` có bản ghi; quản lý phát hành hoá đơn nháp của hợp đồng QA; khẳng định cả hai nhận thông báo trong hộp thư portal. Banner thật trên điện thoại do chủ dự án xem.
- [x] Commit; cập nhật P07-1 trong V2 (phần server).

### Task 6: Smoke production chỉ đọc

**Files:** `tests/e2e/prod-smoke.spec.ts` (project `prod-smoke`, `baseURL` từ `E2E_PROD_URL`)

- [x] Trang chủ và `/login` trả 200, có tiêu đề; `/api/health` hoặc trang công khai tương đương; không đăng nhập, không ghi.
- [x] Commit; ghi vào P10-3.

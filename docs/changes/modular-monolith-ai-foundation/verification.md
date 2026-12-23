---
type: Verification
title: "Modular Monolith AI foundation — verification"
status: draft
tags: [architecture, verification, evidence]
---

# Modular Monolith AI foundation — xác minh

Mức bằng chứng V1–V8 theo [design](./design.md) và `docs/architecture/project-standards.md`. Mỗi mục ghi
PASS/FAIL/BLOCKED/PENDING/N/A kèm lý do.

## PR 01 — MM-00: kiểm kê và script kiểm tra ranh giới

- Nhánh: `feat/mm-00-inventory`
- SHA đã kiểm tra: `5abd75a5` (cây làm việc sạch)
- Ngày: 20/12/2026

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo (1 `vue/no-v-html` ở `AppAiDevChat.vue` có từ trước; 5 `no-explicit-any` ở `tests/scripts/module-boundaries-analyze.test.ts`) |
| `npm run typecheck` | PASS (`nuxt typecheck`, exit 0) |
| `npx vitest run tests/scripts` | PASS: 12/12 file, 114/114 test |
| `npm run check:boundaries` | PASS: "Module boundaries OK" |
| `npm run knowledge:check` | PASS: "OKF structure verified: 407 concepts, 43 index files" |

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture check | PASS | Năm lệnh trên đều exit 0 |
| V2 unit test cho checker | PASS | `tests/scripts` 114/114, gồm `module-boundaries-*.test.ts` |
| V3 service/integration | N/A | PR 01 không đổi service |
| V4 cloud | PENDING | Chưa có truy vấn catalog chỉ đọc được duyệt |
| V5 trình duyệt | N/A | PR 01 không đổi UI |
| V6 phân quyền/phạm vi | N/A | PR 01 không đổi API hay phân quyền |
| V7 parity/QA tòa | N/A | PR 01 không đổi số liệu hiển thị |
| V8 rollout/flag production | N/A | PR 01 không có cờ hay thay đổi runtime |

### Kết luận Step 4 của baseline (§4.3)

`rooms.status = 'occupied'` **có thể lệch** so với hợp đồng `active`:

- `server/services/contracts/index.ts:362` → `:370`: đổi phòng của hợp đồng `active` là hai lệnh riêng, không cùng transaction.
- Dữ liệu có từ trước migration `20261208095000_phase01_room_integrity.sql` (trigger không rà dữ liệu cũ).

Theo design §7.2, PR 04 vẫn dùng `room.status` và ghi lệch thành cảnh báo dữ liệu. Số liệu thật trên cloud: PENDING (V4).

### Chưa rõ còn mở

Xem [baseline §9](./baseline.md). Quan trọng nhất với PR 04: mục 1–2 (trạng thái cloud, số phòng lệch), 3 (chu trình 11 module), 7 (`totalRooms` đếm phòng `archived`), 10 (404 so với danh sách rỗng ngoài phạm vi).

## PR 04 — MM-01/04A: facade Property, occupancy và CI ranh giới

- Nhánh: `feat/mm-04a-property` (chồng lên `feat/mm-00-inventory`), chưa push
- SHA đã kiểm tra: các lệnh dưới chạy trên cây làm việc sạch tại commit `c05edc35` (sau đợt sửa review cuối). Kiểm tra chạy trên `c05edc35`; commit sau chỉ sửa tài liệu (`npm run knowledge:check` chạy lại sau commit đó).
- Ngày: 20/12/2026
- Đổi tên thư mục facade: `server/modules/` → `server/domains/` (commit `495b4110`), vì Nitro dành riêng `server/modules` và `nuxt typecheck` hỏng khi dùng tên đó. Chỉ đổi đường dẫn, không đổi hành vi.

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` (với `allowTbd: false`) | PASS: "Module boundaries OK"; không có mục stale, mọi mục có owner, reason, removeBy |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo (đã có từ PR 01) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS: 722/722 file, 5345/5345 test |
| `npm run check:patterns` | PASS: "No banned error-handling patterns found" |
| `npm run knowledge:check` | PASS: "OKF structure verified: 408 concepts, 43 index files" |

### Bằng chứng theo task

- Task 7 (rule occupancy): TDD RED (import `rules` chưa có) → GREEN 8 test (`tests/server/property/rules.test.ts`).
- Task 8 (facade và `GET /api/buildings/[id]/summary`): RED (module chưa có) → GREEN 9 test summary; suite property, buildings.api, rooms.api 84 test; kiểm tra quyền `rooms.read` và 404 cho manager chưa được gán tòa.
- Task 9 (Dashboard sau cờ `propertySummaryV2`): RED 4/21 fail đúng lý do (cờ bật vẫn ra `total: 18`) → GREEN 38 test (dashboard + property); file mới `tests/server/dashboard/occupancy-parity.test.ts` (5 ca: cờ bật, cờ tắt, đổi cờ giữa hai lần gọi cache, parity với `getBuildingSummary`, cảnh báo trạng thái lạ). Cờ tắt giữ số cũ.
- Task 10 (Building Detail): RED 6 test hero + composable fail → GREEN 8 test; test khẳng định không bao giờ hiện `0` khi lỗi hoặc không có phòng, và cờ tắt không gọi `/summary`. Trạng thái loading/error/ready có test; kiểm tra trực quan chưa chạy.
- Đợt sửa review cuối (TDD, RED trước rồi GREEN): ô "Phòng" dùng `occupancy.total` khi ready (3 test hero); loading `aria-busy` + "Đang tải" (1 test); `occupancyState` chuyển vào `useBuildingSummary`, skeleton chỉ ở lần tải đầu (3 test composable); manager được gán nhận 200 (2 test); checker: `mergeBaseline` (2 test), `formatFindings` với gợi ý sửa (6 test), `.js`/`.mjs` → `.ts` và `~~/shared` (2 test), `shared/**` là shared (1 test); `listUnscopedBuildingIds` (2 test), `ListMatchRepository` (2 test chuyển từ `SearchRepository`).

### Cạnh baseline trước và sau

| Mốc | deep-import | cycle | Tổng |
|---|---|---|---|
| Trước (`e22f9fb9`, ghi tại `b5d11252`) | 178 | 1 | 179 |
| Sau (PR 04) | 172 | 1 | 173 |

PR 04 thêm facade; baseline Property chỉ giảm nhờ chuyển helper `listMatchIds` từ `server/services/search/list-match.ts` (operations) sang `server/utils/list-match.ts` (shared), RPC sang `server/repositories/list-match.ts` (shared). Sáu mục hết hiệu lực và đã xoá: 2 Property (buildings, rooms → list-match), 1 billing, 1 leasing, 1 tenancy (→ list-match) và 1 operations (list-match → `repositories/buildings/visibility.ts`). Không thêm mục nào. Tám cạnh Property còn lại đổi `removeBy` sang mốc của module đích, giữ `owner: "property"`: `MM-04B` ×3 (leasing), `MM-04D` ×4 (operations), `MM-09` ×1 (identity-access). Các module khác giữ `removeBy` theo module (tenancy, leasing, documents `MM-04B`; utilities, billing, finance `MM-04C`; operations, notifications `MM-04D`; ai `MM-05A`; identity-access, shared, adapter và chu trình `MM-09`). CI chạy `npm run check:boundaries` ngay sau lint. `--write-baseline` nay gộp theo khoá và giữ owner/reason/removeBy; chạy lại trên baseline hiện tại không đổi file nào (đã kiểm bằng `git diff`).

### Nghiệm thu BI

| Mục | Kết quả | Lý do |
|---|---|---|
| BI-01 phần Dashboard ↔ Detail | **PENDING** | Bằng chứng unit/service: test parity cùng `occupied` và `total` trên fixture Vĩnh Tân (14/16, 1 trống, 1 bảo trì); hero ô "Phòng" dùng cùng `total` với "Đang ở" khi cờ bật (test 16 và 14/16 khi có phòng archived). Chờ so số thật trên tòa QA bằng trình duyệt. Phần trợ lý thuộc PR 07 |
| BI-03 | **PENDING** | Bằng chứng unit/service: manager chưa được gán tòa nhận 404 ở `/summary`, manager được gán nhận 200 kèm occupancy, tenant bị từ chối (test facade và route). Cache, deep link cần trình duyệt/phiên thật; AI thuộc PR 07 |
| BI-04 | **PENDING** | Bằng chứng component/composable: tòa chưa có phòng hiện "— Chưa có phòng", lỗi tải hiện "— Không tải được", không bao giờ hiện `0`; loading có `aria-busy` và "Đang tải" cho trình đọc màn hình; refresh giữ số cũ; trạng thái lạ vào `other` kèm cảnh báo. Chưa xem trực quan |
| BI-05 | PASS một phần / N/A | Tòa QA/ẩn theo scope hiện có, chưa kiểm trên trình duyệt (PENDING). "Trên 100 tòa" và "trùng tên": N/A cho PR 04, thuộc AI (PR 07) |

Chênh lệch số Dashboard do loại phòng `archived` trên tòa QA: **PENDING** (cần trình duyệt/DB thật để so số cũ và số mới).

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | rules 8 test; hero + composable 15 test; scripts module-boundaries 48 test |
| V3 service/integration | PASS | summary, scope, parity Dashboard |
| V4 cloud | PENDING | Chưa đo số phòng lệch `rooms.status` trên cloud |
| V5 trình duyệt | PENDING | Checklist bên dưới |
| V6 phân quyền/phạm vi | PASS | 404/403 và 200 cho manager được gán có test ở Task 8 |
| V7 parity/QA tòa | PENDING | Cần so Dashboard với Detail trên tòa QA thật |
| V8 rollout/flag production | PENDING | `propertySummaryV2` còn tắt ở production |

### Checklist trình duyệt cho chủ dự án (đặt `NUXT_PUBLIC_PROPERTY_SUMMARY_V2=true`, mở `/dashboard/buildings/<tòa QA>`)

- [ ] 360, 768, 1440 px: ô "Đang ở" hiện `{occupied}/{total}`, không xuống dòng, tràn hay cuộn ngang; cao bằng ô "Phòng" và "Dịch vụ".
- [ ] Giới hạn mạng: skeleton hiện, không nhảy bố cục khi có số. Bấm làm mới: số cũ giữ nguyên, không quay về skeleton.
- [ ] Tòa có phòng archived: ô "Phòng" bằng `total` của ô "Đang ở" (ví dụ 16 và 14/16), không còn lệch số khi cờ bật.
- [ ] Chặn `/api/buildings/*/summary` trong DevTools: hiện "— Không tải được", không hiện `0`.
- [ ] Tòa chưa có phòng hiện "— Chưa có phòng"; liên kết "Thêm phòng" vẫn dùng được.
- [ ] Bàn phím: thứ tự Tab không đổi; VoiceOver đọc "Đang ở, 14/16 phòng" hoặc lý do, không đọc dấu gạch; khi đang tải đọc "Đang tải".
- [ ] Dark mode: giá trị, nhãn mờ và skeleton đủ tương phản.
- [ ] So số với dòng của tòa trên Dashboard (cờ bật): `total` phải khớp, đã loại phòng archived. Ghi chênh lệch so với cờ tắt.
- [ ] Cờ tắt: ô hiện `0` như trước, Network không có request `/summary`.
- [ ] Ghi kết quả vào mục này và cập nhật R-021 khi bật cờ production.

### Trước khi bật cờ `propertySummaryV2`

- [ ] Xác nhận trên trình duyệt ô "Phòng" và "Đang ở" khớp `total` trên tòa có phòng archived (sửa I2 của review cuối).
- [ ] Khối lượng cảnh báo: `console.warn('[property] UNKNOWN_ROOM_STATUS')` ở Dashboard chạy mỗi request, kể cả khi trúng cache. Chuyển về nhánh cache-miss hoặc giới hạn tần suất trước khi bật cờ.
- [ ] Hero loading: đã có `aria-busy` và "Đang tải"; còn cần nút thử lại cho trạng thái "Không tải được" (hiện chỉ làm mới cả trang).
- [ ] Test phạm vi manager được gán (200 kèm occupancy) đã có; xác nhận thêm bằng phiên manager thật trên tòa QA.
- [ ] Hoàn tất checklist trình duyệt ở trên và ghi kết quả.

## PR 02 — MM-02: quyền, thu hồi, QA, file và manifest backup

- Nhánh: `feat/mm-02-security-tests`, chưa push
- SHA đã kiểm tra: `27f87528` (cây làm việc sạch; commit đóng PR chỉ sửa tài liệu, `npm run knowledge:check` chạy lại sau commit đó)
- Ngày: 20/12/2026
- Phạm vi: không áp migration, không chạy gì lên cloud DB, không chạy workflow. Mọi mục cloud ghi PENDING.

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` | PASS: "Module boundaries OK"; không thêm mục baseline |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo `no-explicit-any` (đã có từ PR 01) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS: 732/732 file, 5450/5450 test |
| `npm run knowledge:check` | PASS: "OKF structure verified: 408 concepts, 43 index files" |

### Kết quả theo gap

| Gap | Kết quả | Lý do, test đỏ trước sửa, lỗi đã sửa |
|---|---|---|
| MM-G16 manifest backup | PASS (test); PENDING (chạy thật) | Task 12: thêm bucket `expense-receipts`, phát hiện thiếu bảng và chép thiếu file; đỏ trước sửa: 9 test fail + 2 file lỗi import. Task 13: digest nội dung, `changedKeys`, verdict PASS/FAIL/CHANGED; đỏ trước sửa: 16 test. Chưa chạy `workflow_dispatch` backup và drill trên cloud. |
| MM-G04 ghi từ môi trường thử | PASS (guard, registry); BLOCKED (DB riêng) | Task 14: từ chối ghi thử khi không rõ DB đích (`NUXT_NONPROD_DB_REF`); đỏ trước sửa: 4 test guard (tái hiện bằng cách hoàn nguyên guard). Task 15: registry cho 180 route ghi; 110 route `residual-real-write` vẫn không có guard ngoài production (baseline chấp nhận, removeBy DEC-08). Tách DB phát triển riêng: BLOCKED (DEC-08). |
| MM-G11 dữ liệu riêng phía client | PASS (test); PENDING (thiết bị thật) | Task 16: logout xóa Nuxt data, nháp form, mã hội thoại AI; đổi người dùng trên cùng thiết bị hoặc tab xóa dữ liệu; đỏ trước sửa: 3 file test. Thiết bị thật, back/forward, hai tab, service worker cũ: PENDING (P07-2). |
| MM-G03 R-019 | PASS (ma trận actor, file migration); PENDING (áp cloud) | Task 17: ma trận actor, 9 test, đặc tả hành vi hiện tại, không có lỗi phân quyền. Task 20: file migration `20261220150000_r019_revoke_client_grants.sql` (file-only), fixture, snapshot; test đỏ trước khi có file migration (ENOENT); vòng sửa review thêm test future function. Chưa áp; chưa chạy fixture trên DB đích; chưa rút thời hạn token. R-019 chưa đóng. |
| MM-G18 file và signed URL | PASS (test); BLOCKED (khôi phục Storage đầu cuối) | Task 18: một nguồn `SIGNED_URL_TTL`; test quét 7 file đỏ trước sửa; ma trận quyền tải file 7 test, không có lỗi. Khôi phục Storage đầu cuối cần DB riêng: BLOCKED (DEC-08). |
| MM-G24 cache nhiều instance | PASS (đặc tả); PENDING (sửa cache, PR 05/07) | Task 19: 4 test đặc tả giới hạn trễ, không có lỗi P0 (thu hồi gán tòa có hiệu lực ngay). Cache vẫn trong bộ nhớ từng instance; sửa bằng tín hiệu chia sẻ thuộc PR 05/07. |

### Giới hạn trễ cache giữa instance (Task 19)

| Dữ liệu | Giới hạn trễ | Bằng chứng |
|---|---|---|
| Dashboard | 20 giây | test: B trả số cũ ở 19 999 ms, số mới ở 20 001 ms |
| Báo cáo vận hành đang mở | 15 giây | giá trị trong source (`server/services/operations-report/cache.ts:5`, 15 giây); test: PENDING |
| Báo cáo đã chốt | 300 giây | test: cũ ở 299 999 ms, mới ở 300 001 ms |
| Danh mục | 300 giây | giá trị trong source; PENDING test (Task 19 không có test riêng) |
| Tài khoản (xóa, khóa, đổi role) | 15 giây | test: instance ấm cho qua ở 14 999 ms, 404 ở 15 001 ms; instance lạnh 404 ngay |
| Gán tòa của manager | 0 giây | test: request kế tiếp truyền `[]` xuống repository |

Đề xuất cho PR 05: dùng tín hiệu phiên bản dữ liệu chia sẻ (ví dụ phiên bản dữ liệu lưu trong DB), để báo cáo đã chốt và Dashboard không phụ thuộc TTL theo instance.

### Mục chấp nhận rủi ro chờ chủ dự án quyết định

- **Tài khoản bị xóa, khóa hoặc đổi role vẫn qua được tối đa 15 giây trên instance ấm.** Trạng thái: PENDING owner decision. Lựa chọn: (a) chấp nhận giới hạn 15 giây như đã ghi; (b) kiểm tra lại tài khoản ở mọi mutation; (c) tín hiệu thu hồi chia sẻ giữa instance. Chưa có quyết định, không đổi code.

### Số route ghi ngoài production (Task 15)

180 route ghi: `qa-guard` 45, `blocked-outside-production` 1, `own-account` 16, `worker-secret` 8, `residual-real-write` 110 (`RESIDUAL_ROUTE_BASELINE = 110`, test ratchet chính xác).

Tiền tố của 110 route residual: `access-requests/` 2, `ai/` 3, `assignments/` 3, `billing/` 20, `building-expenses/` 5, `building-other-incomes/` 3, `buildings/[id]/qa-clone` 1, `contract-documents/` 4, `contracts/` 33, `identity/` 1, `meter-readings/` 3, `operations-report/` 2, `profit-sharing/` 4, `reserve-funds/` 3, `shared-expenses/` 4, `tenant-accounts/` 1, `tenant-support-requests/` 1, `tenants/` 14, `users/` 3. Tất cả `removeBy` DEC-08.

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | scripts backup, write-policy, signed-url, private-client-state |
| V3 service/integration | PASS | actor matrix, file access matrix, multi-instance cache |
| V4 cloud | PENDING | Catalog grant của R-019 chưa chụp; migration chưa áp |
| V5 trình duyệt | PENDING | A→B trên trình duyệt thật (P07-2) |
| V6 phân quyền/phạm vi | PASS | Ma trận actor và ma trận file có test |
| V7 thiết bị thật | PENDING | P07-2: thiết bị thật, back/forward, hai tab, service worker cũ |
| V8 rollout production | PENDING | Chưa merge; backup/drill thật và migration R-019 chưa chạy |

### Điều kiện trước rollout

- `NUXT_NONPROD_DB_REF` là điều kiện bắt buộc cho dev và E2E: thiếu biến này guard từ chối ghi của route `qa-guard` ngoài production (`[NONPROD_DB_UNKNOWN]`). Hiện local và E2E đang trỏ vào DB production (DB riêng: BLOCKED, DEC-08), nên giá trị đúng hôm nay là project ref của production. Guard chỉ xác nhận DB đích, không ngăn ghi vào production, và 110 route `residual-real-write` không qua guard này.
- Khi áp migration thủ công cho PR 05/07, BỎ QUA `20261220150000_r019_revoke_client_grants.sql` cho đến khi W5b-4 được duyệt.
- Migration R-019 (`20261220150000_r019_revoke_client_grants.sql`) chỉ là file, CHƯA ÁP. Áp, chạy fixture và chụp snapshot đang PENDING chủ dự án theo V2 W5b-4, gồm quyết định về dòng revoke EXECUTE toàn cục khỏi PUBLIC đang để dạng comment.
- Manifest backup v2 và digest: chạy backup và drill thật là PENDING sau merge.

### Checklist cho chủ dự án

- [ ] Sau merge: GitHub Actions, workflow backup, `Run workflow` (`workflow_dispatch`), rồi chạy drill. Mong đợi: drill PASS hoặc CHANGED, không có `table missing` hay `bucket copied short`.
- [ ] Đặt `NUXT_NONPROD_DB_REF=<project ref của production>` trên máy dev và máy chạy E2E (hiện chưa có DB thử riêng, DEC-08). Guard chỉ xác nhận DB đích, không ngăn ghi vào production.
- [ ] Mở log production sau deploy: tìm `[runtime-identity]`; không có cảnh báo nghĩa là `VERCEL=1` đúng.
- [ ] Duyệt migration R-019, chạy `supabase/verification/r019_client_grants_snapshot.sql` để chụp trạng thái trước, chạy fixture `supabase/tests/r019-client-grants.sql` (dán nội dung migration vào vị trí đánh dấu), rồi áp theo W5b-4; quyết định dòng revoke toàn cục khỏi PUBLIC.
- [ ] Supabase Dashboard, Authentication, rút thời hạn JWT expiry (access token).
- [ ] Trên thiết bị thật: đăng nhập A, tạo nháp, logout, đăng nhập B: không còn nháp và dữ liệu cũ của A; thử thêm back/forward và hai tab. Hai hành vi chủ ý: logout ở tab B cũng xóa nháp đang mở ở tab A của cùng người dùng; đổi người dùng chỉ xóa `useState` (ví dụ tiêu đề header `app-header-title`) khi trang được mount lại.
- [ ] Quyết định TTL của báo cáo đã chốt (300 giây hiện tại) và mục chấp nhận rủi ro 15 giây ở trên (PR 05).

## PR 03 — MM-03: fixture BI, telemetry và baseline đo lường

- Nhánh: `feat/mm-03-fixtures-telemetry`, chưa push
- SHA đã kiểm tra: `4fdf33c0` (cây làm việc sạch; commit đóng PR chỉ sửa tài liệu, `npm run knowledge:check` chạy lại sau commit đó)
- Ngày: 21/12/2026
- Phạm vi: chỉ file và test. Không chạy đo trên DB dùng chung, không áp migration, không chạy Playwright. Số thật BLOCKED (DEC-08).

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` | PASS: "Module boundaries OK"; không thêm mục baseline |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo `no-explicit-any` (đã có từ PR 01) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS: 736/736 file, 5502 test đạt + 4 expected fail (D1–D4) |
| `npm run knowledge:check` | PASS (chạy lại sau commit đóng PR; xem kết quả cuối mục) |

### Kết quả theo mục

| Mục | Kết quả | Lý do |
|---|---|---|
| Fixture BI và bộ sinh S/M/L (Task 22) | PASS (test) | Tỷ lệ thu chuẩn = 124,5 ÷ 142,7, hiển thị 87,2% (làm tròn 0,1 điểm), lấp đầy 87,5% (42/48); lấy từ fixture, không hằng số riêng. S/M/L tất định, S có 2.400 khóa phòng×kỳ duy nhất. Đỏ trước sửa: module thiếu. |
| D1–D4 (Task 23) | PASS (đặc tả); sửa ở PR 05 | Bốn `it.fails`; đã chạy bản bỏ `.fails` thì mỗi test FAIL đúng lỗi: D1 `expected '2026-12' to be '2026-10'`; D2 `expected 0 to be 5000000` (Bình Thạnh 105+106, cửa sổ là năm dương lịch 2027); D3 `expected 1 to be 2` (danh sách đã `overdue`, Dashboard dùng ngày UTC); D4 `expected 2 to be 1`. Lưu ý D4: test hiện dùng bản gương fixture `toInvoiceBrowseRows` (chỉ trạng thái `issued`), PR 05 phải chạy D4 qua truy vấn drill-down thật. D4 khẳng định thêm Dashboard `count` = 2 và các dòng mong đợi chứa `bi-inv-vinh-tan-102-202612`, nên chỉ bản sửa drill-down đúng mới lật được test. D2/D3 chạy qua RPC mock; nếu PR 05 sửa chúng bằng SQL thay vì gộp ở TS thì phải trỏ lại các test này. |
| Telemetry (Task 24) | PASS (test) | Chỉ route template (`matchedRoute`, nếu không khớp thì `/api/*`); mỗi bản ghi là một dòng `[api-performance] {json}`; `kind` slow/error/sample; `NUXT_API_PERF_SAMPLE_RATE` mặc định 0, giá trị sai hoặc rỗng coi là 0, production không đổi khi không đặt. Đỏ trước sửa: 8/13 test. |
| Query budget (Task 25) | PASS (V3, test mock) | dashboard.summary 4, buildings.get 3, buildings.summary 4, rooms.listByBuilding 5, invoices.listOverdue 3, giống nhau ở BI/S/M/L (không N+1). Snapshot Dashboard (dữ liệu mock, không phải egress): `S=561419 M=2787131 L=8340553` byte. Đỏ trước sửa: budget đặt 0 thì ba test route fail. So trên DB thật: BLOCKED (DEC-08). |
| Script `perf:measure` (Task 26) | PASS (18 test); BLOCKED (chạy thật) | Từ chối khi thiếu cờ `--i-confirm-isolated-environment`; deny list `*.supabase.co`, `*.vercel.app`, host của `NUXT_PUBLIC_SITE_URL`, `MEASURE_DENY_HOSTS` (kể cả khi có `--allow-host`); chỉ GET tuần tự, redirect tính là lỗi. Chế độ `run` qua mạng chưa từng chạy. p50/p95/p99, RPS, egress thật: BLOCKED (DEC-08). |
| Spec Playwright timing (Task 27) | PASS (test tĩnh, 19); PENDING (chạy thật) | Chỉ đọc, ép ở runtime (guard `page.route` chặn ghi, `blockedWrites` phải rỗng); log chỉ có route template, UUID thay bằng `:id`. Chưa chạy: `npx playwright test --project=qa mm03-perf-timing` (PENDING chủ dự án). |

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | telemetry, script đo, redact path |
| V3 service/integration | PASS | fixture, budget round-trip, D1–D4 `it.fails` (mock) |
| V4 cloud | N/A | PR 03 không có thay đổi SQL; không đo trên DB thật |
| V5 trình duyệt | PENDING | spec `mm03-perf-timing` chưa chạy |
| V6 phân quyền/phạm vi | N/A | không đổi quyền hay phạm vi |
| V7 thiết bị thật | PENDING | không có |
| V8 rollout production | PENDING | chưa merge; chưa kiểm log mẫu trên Vercel |
| Tải, RPS, egress | BLOCKED (DEC-08) | cần DB và runtime tách biệt; xem [baseline §10](./baseline.md) |

### Mục cần chuyển vào capability khi PR được chấp nhận (không sửa trong PR này)

- `docs/capabilities/api-performance.md` là capability đã chấp nhận, chỉ sửa sau khi được duyệt và xác minh (`docs/workflow.md`). Cần cập nhật khi promote: log chỉ ghi route template (không path thật hay query); có bản ghi `kind: sample` với xác suất `NUXT_API_PERF_SAMPLE_RATE` (0–1, mặc định 0); trường `coldStart`, `region`, `storageRoundTrips`, `externalRoundTrips`.

### Câu hỏi cho chủ dự án

- Định nghĩa "tổng phải thu" cho cửa sổ fixture (10–12/2026): hiện lấy tổng phát hành không tính `void` (142.700.000), tỷ lệ thu 87,2%. Xác nhận hay đổi.
- Có cho đặt `NUXT_API_PERF_SAMPLE_RATE` nhỏ (ví dụ 0,05) trên production để có p95 thật không? Log tăng theo tỷ lệ; mặc định vẫn 0.

### Checklist cho chủ dự án

- [ ] Chạy `npx playwright test --project=qa mm03-perf-timing` trên máy có phiên E2E, đính kèm `mm03-perf.json`.
- [ ] Khi có môi trường tách biệt: đặt `NUXT_API_PERF_SAMPLE_RATE=1`, chạy `npm run perf:measure -- run --base-url … --routes … --i-confirm-isolated-environment` cho ba luồng (Dashboard, Building Detail, danh sách công nợ), ghi vào [baseline §10](./baseline.md).
- [ ] Xác nhận một dòng log mẫu trên runtime Vercel có `route` dạng template.
- [ ] Trả lời hai câu hỏi ở trên.

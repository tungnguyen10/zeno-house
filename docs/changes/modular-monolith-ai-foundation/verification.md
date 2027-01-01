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

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #61); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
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

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #62); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
- Nhánh: `feat/mm-04a-property` (chồng lên `feat/mm-00-inventory`)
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

- [x] 360, 768, 1440 px: ô "Đang ở" hiện `{occupied}/{total}`, không xuống dòng, tràn hay cuộn ngang; cao bằng ô "Phòng" và "Dịch vụ". (Đạt 30/12/2026, xem [QA tòa QA](#qa-trình-duyệt-trên-tòa-qa-30122026))
- [ ] Giới hạn mạng: skeleton hiện, không nhảy bố cục khi có số. Bấm làm mới: số cũ giữ nguyên, không quay về skeleton.
- [ ] Tòa có phòng archived: ô "Phòng" bằng `total` của ô "Đang ở" (ví dụ 16 và 14/16), không còn lệch số khi cờ bật.
- [x] Chặn `/api/buildings/*/summary` trong DevTools: hiện "— Không tải được", không hiện `0`. (Đạt 30/12/2026, xem [QA tòa QA](#qa-trình-duyệt-trên-tòa-qa-30122026))
- [ ] Tòa chưa có phòng hiện "— Chưa có phòng"; liên kết "Thêm phòng" vẫn dùng được.
- [ ] Bàn phím: thứ tự Tab không đổi; VoiceOver đọc "Đang ở, 14/16 phòng" hoặc lý do, không đọc dấu gạch; khi đang tải đọc "Đang tải".
- [ ] Dark mode: giá trị, nhãn mờ và skeleton đủ tương phản.
- [x] So số với dòng của tòa trên Dashboard (cờ bật): `total` phải khớp, đã loại phòng archived. Ghi chênh lệch so với cờ tắt. (Đạt 30/12/2026, xem [QA tòa QA](#qa-trình-duyệt-trên-tòa-qa-30122026))
- [x] Cờ tắt: ô hiện `0` như trước, Network không có request `/summary`. (Đạt 30/12/2026, xem [QA tòa QA](#qa-trình-duyệt-trên-tòa-qa-30122026))
- [ ] Ghi kết quả vào mục này và cập nhật R-021 khi bật cờ production.

### Trước khi bật cờ `propertySummaryV2`

- [ ] Xác nhận trên trình duyệt ô "Phòng" và "Đang ở" khớp `total` trên tòa có phòng archived (sửa I2 của review cuối).
- [x] Khối lượng cảnh báo: `console.warn('[property] UNKNOWN_ROOM_STATUS')` ở Dashboard chỉ ghi một lần cho mỗi bản cache (20 giây), không lặp lại khi trúng cache (sửa 23/12/2026, có test).
- [x] Hero: trạng thái "Không tải được" có nút "Thử lại", chỉ tải lại số của ô này và giữ focus bàn phím (sửa 23/12/2026, có test component; chưa xem trên trình duyệt, kiểm cùng C-04-4).
- [ ] Test phạm vi manager được gán (200 kèm occupancy) đã có; xác nhận thêm bằng phiên manager thật trên tòa QA.
- [ ] Hoàn tất checklist trình duyệt ở trên và ghi kết quả.

## PR 02 — MM-02: quyền, thu hồi, QA, file và manifest backup

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #63); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
- Nhánh: `feat/mm-02-security-tests`
- SHA đã kiểm tra: `27f87528` (cây làm việc sạch; commit đóng PR chỉ sửa tài liệu, `npm run knowledge:check` chạy lại sau commit đó)
- Ngày: 20/12/2026
- Phạm vi: không áp migration, không chạy gì lên cloud DB, không chạy workflow. Mọi mục cloud ghi PENDING.

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` | PASS: "Module boundaries OK"; không thêm mục baseline |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo (đã có trước PR 07) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS: 732/732 file, 5450/5450 test |
| `npm run knowledge:check` | PASS: "OKF structure verified: 408 concepts, 43 index files" |

### Kết quả theo gap

| Gap | Kết quả | Lý do, test đỏ trước sửa, lỗi đã sửa |
|---|---|---|
| MM-G16 manifest backup | PASS (test); PENDING (chạy thật) | Task 12: thêm bucket `expense-receipts`, phát hiện thiếu bảng và chép thiếu file; đỏ trước sửa: 9 test fail + 2 file lỗi import. Task 13: digest nội dung, `changedKeys`, verdict PASS/FAIL/CHANGED; đỏ trước sửa: 16 test. Chưa chạy `workflow_dispatch` backup và drill trên cloud. |
| MM-G04 ghi từ môi trường thử | PASS (guard, registry); BLOCKED (DB riêng) | Task 14: từ chối ghi thử khi không rõ DB đích (`NUXT_NONPROD_DB_REF`); đỏ trước sửa: 4 test guard (tái hiện bằng cách hoàn nguyên guard). Task 15: registry cho 180 route ghi; 110 route `residual-real-write` vẫn không có guard ngoài production (baseline chấp nhận, removeBy DEC-08). Tách DB phát triển riêng: BLOCKED (DEC-08). |
| MM-G11 dữ liệu riêng phía client | PASS (test); PENDING (thiết bị thật) | Task 16: logout xóa Nuxt data, nháp form, mã hội thoại AI; đổi người dùng trên cùng thiết bị hoặc tab xóa dữ liệu; đỏ trước sửa: 3 file test. Thiết bị thật, back/forward, hai tab, service worker cũ: PENDING (P07-2). |
| MM-G03 R-019 | PASS (ma trận actor, migration đã áp, thời hạn token 900 giây) | Task 17: ma trận actor, 9 test, đặc tả hành vi hiện tại, không có lỗi phân quyền. Task 20: file migration `20261220150000_r019_revoke_client_grants.sql` (file-only), fixture, snapshot; test đỏ trước khi có file migration (ENOENT); vòng sửa review thêm test future function. Đã áp 31/12/2026 (xem [R-019 đã áp](#r-019-đã-áp-31122026)); chưa rút thời hạn token. R-019 chưa đóng. |
| MM-G18 file và signed URL | PASS (test); BLOCKED (khôi phục Storage đầu cuối) | Task 18: một nguồn `SIGNED_URL_TTL`; test quét 7 file đỏ trước sửa; ma trận quyền tải file 7 test, không có lỗi. Khôi phục Storage đầu cuối cần DB riêng: BLOCKED (DEC-08). |
| MM-G24 cache nhiều instance | PASS (đặc tả); PENDING (sửa cache, PR 05/07) | Task 19: 4 test đặc tả giới hạn trễ, không có lỗi P0 (thu hồi gán tòa có hiệu lực ngay). Cache vẫn trong bộ nhớ từng instance; sửa bằng tín hiệu chia sẻ thuộc PR 05/07. |

### Giới hạn trễ cache giữa instance (Task 19)

| Dữ liệu | Giới hạn trễ | Bằng chứng |
|---|---|---|
| Dashboard | 20 giây | test: B trả số cũ ở 19 999 ms, số mới ở 20 001 ms |
| Báo cáo vận hành đang mở | 15 giây | giá trị trong source (`server/services/operations-report/cache.ts:5`, 15 giây); test: PENDING |
| Báo cáo đã chốt | 300 giây | test: cũ ở 299 999 ms, mới ở 300 001 ms |
| Danh mục | 300 giây | giá trị trong source; PENDING test (Task 19 không có test riêng) |
| Tài khoản (xóa, khóa, đổi role) | Đọc: 15 giây; ghi: 0 giây (từ 31/12/2026) | test: đọc trên instance ấm cho qua ở 14 999 ms, 404 ở 15 001 ms; instance lạnh 404 ngay; mọi POST/PUT/PATCH/DELETE kiểm lại tài khoản |
| Gán tòa của manager | 0 giây | test: request kế tiếp truyền `[]` xuống repository |

Đề xuất cho PR 05: dùng tín hiệu phiên bản dữ liệu chia sẻ (ví dụ phiên bản dữ liệu lưu trong DB), để báo cáo đã chốt và Dashboard không phụ thuộc TTL theo instance.

### Mục chấp nhận rủi ro chờ chủ dự án quyết định

- **Tài khoản bị xóa, khóa hoặc đổi role vẫn đọc được tối đa 15 giây trên instance ấm.** Cập nhật 31/12/2026: đã làm (b), xem [Thu hồi phiên khi xóa người dùng](#thu-hồi-phiên-khi-xóa-người-dùng-31122026); phần đọc 15 giây vẫn PENDING owner decision. Ghi chép ban đầu: Lựa chọn: (a) chấp nhận giới hạn 15 giây như đã ghi; (b) kiểm tra lại tài khoản ở mọi mutation; (c) tín hiệu thu hồi chia sẻ giữa instance. Chưa có quyết định, không đổi code.

### Số route ghi ngoài production (Task 15)

180 route ghi: `qa-guard` 45, `blocked-outside-production` 1, `own-account` 16, `worker-secret` 8, `residual-real-write` 110 (`RESIDUAL_ROUTE_BASELINE = 110`, test ratchet chính xác).

Tiền tố của 110 route residual: `access-requests/` 2, `ai/` 3, `assignments/` 3, `billing/` 20, `building-expenses/` 5, `building-other-incomes/` 3, `buildings/[id]/qa-clone` 1, `contract-documents/` 4, `contracts/` 33, `identity/` 1, `meter-readings/` 3, `operations-report/` 2, `profit-sharing/` 4, `reserve-funds/` 3, `shared-expenses/` 4, `tenant-accounts/` 1, `tenant-support-requests/` 1, `tenants/` 14, `users/` 3. Tất cả `removeBy` DEC-08.

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | scripts backup, write-policy, signed-url, private-client-state |
| V3 service/integration | PASS | actor matrix, file access matrix, multi-instance cache |
| V4 cloud | Một phần | 31/12/2026: đã chụp grant, chạy thử và áp R-019; đã rút thời hạn token còn 900 giây |
| V5 trình duyệt | PENDING | A→B trên trình duyệt thật (P07-2) |
| V6 phân quyền/phạm vi | PASS | Ma trận actor và ma trận file có test |
| V7 thiết bị thật | PENDING | P07-2: thiết bị thật, back/forward, hai tab, service worker cũ |
| V8 rollout production | PENDING | Chưa lên `main`; backup/drill thật và migration R-019 chưa chạy |

### Điều kiện trước rollout

- `NUXT_NONPROD_DB_REF` là điều kiện bắt buộc cho dev và E2E: thiếu biến này guard từ chối ghi của route `qa-guard` ngoài production (`[NONPROD_DB_UNKNOWN]`). Hiện local và E2E đang trỏ vào DB production (DB riêng: BLOCKED, DEC-08), nên giá trị đúng hôm nay là project ref của production. Guard chỉ xác nhận DB đích, không ngăn ghi vào production, và 110 route `residual-real-write` không qua guard này.
- Khi áp migration thủ công cho PR 05/07, BỎ QUA `20261220150000_r019_revoke_client_grants.sql` cho đến khi W5b-4 được duyệt.
- Migration R-019 (`20261220150000_r019_revoke_client_grants.sql`) đã áp 31/12/2026. Dòng revoke EXECUTE toàn cục khỏi PUBLIC vẫn để dạng comment, không áp.
- Manifest backup v2 và digest: chạy backup và drill thật là PENDING sau merge.

### Checklist cho chủ dự án

- [ ] Sau merge: GitHub Actions, workflow backup, `Run workflow` (`workflow_dispatch`), rồi chạy drill. Mong đợi: drill PASS hoặc CHANGED, không có `table missing` hay `bucket copied short`.
- [ ] Đặt `NUXT_NONPROD_DB_REF=<project ref của production>` trên máy dev và máy chạy E2E (hiện chưa có DB thử riêng, DEC-08). Guard chỉ xác nhận DB đích, không ngăn ghi vào production.
- [ ] Mở log production sau deploy: tìm `[runtime-identity]`; không có cảnh báo nghĩa là `VERCEL=1` đúng.
- [x] (31/12/2026) Duyệt migration R-019, chạy `supabase/verification/r019_client_grants_snapshot.sql` để chụp trạng thái trước, chạy fixture `supabase/tests/r019-client-grants.sql` (dán nội dung migration vào vị trí đánh dấu), rồi áp theo W5b-4; quyết định dòng revoke toàn cục khỏi PUBLIC.
- [x] (31/12/2026: 900 giây) Supabase Dashboard, Authentication, rút thời hạn JWT expiry (access token).
- [ ] Trên thiết bị thật: đăng nhập A, tạo nháp, logout, đăng nhập B: không còn nháp và dữ liệu cũ của A; thử thêm back/forward và hai tab. Hai hành vi chủ ý: logout ở tab B cũng xóa nháp đang mở ở tab A của cùng người dùng; đổi người dùng chỉ xóa `useState` (ví dụ tiêu đề header `app-header-title`) khi trang được mount lại.
- [ ] Quyết định TTL của báo cáo đã chốt (300 giây hiện tại) và mục chấp nhận rủi ro 15 giây ở trên (PR 05).

## PR 03 — MM-03: fixture BI, telemetry và baseline đo lường

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #64); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
- Nhánh: `feat/mm-03-fixtures-telemetry`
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
| V8 rollout production | PENDING | chưa lên `main`; chưa kiểm log mẫu trên Vercel |
| Tải, RPS, egress | BLOCKED (DEC-08) | cần DB và runtime tách biệt; xem [baseline §10](./baseline.md) |

### Mục cần chuyển vào capability khi PR được chấp nhận (không sửa trong PR này)

- `docs/capabilities/api-performance.md` là capability đã chấp nhận, chỉ sửa sau khi được duyệt và xác minh (`docs/workflow.md`). Cần cập nhật khi promote: log chỉ ghi route template (không path thật hay query); có bản ghi `kind: sample` với xác suất `NUXT_API_PERF_SAMPLE_RATE` (0–1, mặc định 0); trường `coldStart`, `region`, `storageRoundTrips`, `externalRoundTrips`.

### Câu hỏi cho chủ dự án

- Định nghĩa "tổng phải thu" cho cửa sổ fixture (10–12/2026): hiện lấy tổng phát hành không tính `void` (142.700.000), tỷ lệ thu 87,2%. Xác nhận hay đổi.
- Có cho đặt `NUXT_API_PERF_SAMPLE_RATE` nhỏ (ví dụ 0,05) trên production để có p95 thật không? Log tăng theo tỷ lệ; mặc định vẫn 0.

### Checklist cho chủ dự án

- [x] Chạy `npx playwright test --project=qa mm03-perf-timing` trên máy có phiên E2E, đính kèm `mm03-perf.json`. (Đạt 30/12/2026, xem [QA tòa QA](#qa-trình-duyệt-trên-tòa-qa-30122026))
- [ ] Khi có môi trường tách biệt: đặt `NUXT_API_PERF_SAMPLE_RATE=1`, chạy `npm run perf:measure -- run --base-url … --routes … --i-confirm-isolated-environment` cho ba luồng (Dashboard, Building Detail, danh sách công nợ), ghi vào [baseline §10](./baseline.md).
- [ ] Xác nhận một dòng log mẫu trên runtime Vercel có `route` dạng template.
- [ ] Trả lời hai câu hỏi ở trên.

## PR 05 — MM-04A/06: quá hạn theo kỳ hóa đơn, đếm một lượt, Finance trong summary

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #65); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
- Nhánh: `feat/mm-05-overdue-finance`
- SHA đã kiểm tra: `45a4529e` cộng commit đóng PR (test repository Finance, dời ghi chú kế hoạch, tài liệu)
- Ngày: 21/12/2026
- Phạm vi: chỉ file và test. Không áp migration, không chạy SQL, không đo trên DB dùng chung, không chạy trình duyệt.

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` | PASS: "Module boundaries OK" |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo `no-explicit-any` (đã có từ PR 01) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS: 746/746 file, 5604/5604 test; không còn `it.fails` D1–D4 |
| `npm run knowledge:check` | PASS: "OKF structure verified: 408 concepts, 43 index files" (chạy lại sau commit đóng PR) |

### Kết quả theo mục

| Mục | Kết quả | Lý do |
|---|---|---|
| Quy tắc quá hạn một nơi (D4, `291bad38`) | PASS (test) | Danh sách, huy hiệu, bộ lọc, cổng khách thuê và Dashboard dùng `isOverdueInvoice`. |
| D1, D3, MM-G20 (`e699b303`) | PASS (test) | Ngày kinh doanh theo giờ Việt Nam; kỳ cũ nhất và `periodCount` cho từng tòa. Đếm quá hạn là một lượt O(n) RIÊNG, không gộp vào vòng xu hướng/doanh thu (để hàm thuần dễ test); vòng tòa × hóa đơn đã bỏ (test 10.000 hóa đơn × 50 tòa = 10.000 lần tra kỳ). |
| D2 (`356e1d74`) | PASS (test, đường v2); PENDING (DB thật) | Bản v2 sau cờ giữ nợ năm trước (5.000.000, `count` 2, kỳ `2026-11`). RPC v1 trên DB thật VẪN bỏ nợ năm trước, nhưng production dùng v2 từ 31/12/2026 (v1.1.4); kiểm sau 01/01/2027 còn PENDING. |
| D1–D4 đã lật | PASS | Cả bốn là test thường. Thông báo FAIL trước sửa (PR 03): D1 `expected '2026-12' to be '2026-10'`; D2 `expected 0 to be 5000000`; D3 `expected 1 to be 2`; D4 `expected 2 to be 1`. Test ở Task 30–32 có chạy đỏ cho phần UI/v2 (Task 31: 13 test đỏ; Task 32: 12 test đỏ); phần D1/D3 ở Task 30 không chụp được lần chạy đỏ riêng (Deviation trong báo cáo Task 30). |
| Migration `20261221090000_dashboard_source_snapshot_v2.sql` | ĐÃ ÁP lên production 30/12/2026; cờ bật 31/12/2026 | Fixture `supabase/tests/mm05-dashboard-snapshot-v2.sql` đạt CHECK 1–5 (rollback). Chưa tạo lại `database.types.ts`. Truy vấn hóa đơn mang sang quét mọi kỳ năm trước (`period_year < năm hiện tại`, trạng thái `issued/partial/overdue`, `balance_amount > 0`): đã kiểm, 0,2 ms, dùng chỉ mục. Có test tĩnh cho file (revoke/grant, `service_role`, R-019). Fallback: lỗi `PGRST202`/`42883` quay về v1 và ghi `[dashboard] SNAPSHOT_V2_MISSING` một lần mỗi instance. |
| BI-02 service (Task 32) | PASS (test) | Mỗi mục quá hạn của Dashboard mở đúng các dòng nó đếm: Vĩnh Tân 1 dòng (phòng 101, 10/2026, 3.200.000); URL tất cả năm không phạm vi 3 dòng, 9.500.000. |
| Thay đổi người dùng thấy | PASS (test); PENDING (trình duyệt) | (1) Cổng khách thuê: hóa đơn trả một phần đã quá hạn nay hiện "quá hạn". (2) Danh sách nội bộ: huy hiệu và bộ lọc quá hạn gồm cả `partial`. (3) Cảnh báo quá hạn mở danh sách mọi kỳ: "Từ MM/YYYY", "Tất cả năm"; bộ lọc Tháng và nút chuyển năm bị khóa khi chọn tất cả năm. Kiểm tra 360 và 1440 px cùng focus: PENDING (chưa chạy trình duyệt). |
| Finance (Tasks 33–34) | PASS (test); PENDING (bật cờ) | Sau `billing.read` và `NUXT_BUILDING_FINANCE_SUMMARY` (tắt mặc định); bốn trạng thái (có `finance`; không có khóa khi thiếu quyền/cờ tắt; `null` khi không có gì trong phạm vi; `FINANCE_UNAVAILABLE` khi lỗi, vẫn trả occupancy). Khoản thu tháng này trên hóa đơn kỳ trước đã trả đủ được tính (sửa ở fix round 1, `45a4529e`) và test repository xác nhận mỗi dòng khoản thu mang kỳ và trạng thái hóa đơn. Đối soát chỉ kiểm tính nhất quán của kỳ hiện tại, không đối chiếu với Dashboard trên DB thật. |
| Ngoại lệ quy tắc quá hạn (follow-up) | Ghi nhận | `app/components/billing/BillingPaymentsStep.vue` (`deriveBucket`) vẫn giữ quy tắc riêng: hóa đơn trả một phần quá hạn nằm ở nhóm "partial" và so với ngày UTC. Mọi nơi khác dùng `isOverdueInvoice`. Follow-up: chuyển bước này sang quy tắc chung. |
| Thay đổi người dùng thấy: e-mail và thông báo | Ghi nhận | E-mail hóa đơn (`invoice-email/document.ts`) và thông báo khách thuê nay gắn nhãn "quá hạn" cho hóa đơn trả một phần đã quá hạn (trước đây không). |
| Đối soát Finance | Ghi nhận | Đối soát chỉ cảnh báo (không lỗi) với hóa đơn đã trả trước ngày 1 của kỳ và với các khoản điều chỉnh; hai trường hợp này làm tổng không khớp theo thiết kế. |
| Repository Finance trên DB thật | PENDING | Repository Finance không có chốt chặn giới hạn 1000 dòng của PostgREST, và các bộ lọc `.or()` nối chuỗi chưa được kiểm trên DB thật. Cần kiểm trên tòa QA/kích thước thật. |
| Giới hạn đã biết của Finance | Ghi nhận | Hóa đơn kỳ trước có số dư ÂM (tín dụng) không nằm trong số dư cuối vì truy vấn chỉ lấy `balance_amount > 0` cho kỳ trước. |
| Budget (MM-G14) | PASS (test mock) | `dashboard.summary` 4 (cờ v2 tắt hoặc bật, bằng nhau ở BI/S/M/L); `buildings.summary` 4 (cờ tắt) và 6 (cờ bật); `invoices.listOverdue` 3. So trên DB thật: BLOCKED (DEC-08). |
| `[mm05-snapshot-bytes]` | Ghi nhận; payload thật BLOCKED (DEC-08) | `v1 S=285524 M=1417151 L=4240603 v2 S=382859 M=1806491 L=5662153`. Chỉ là các dòng thêm của fixture, KHÔNG phải bằng chứng payload (xem [baseline §10](./baseline.md)). |
| Tín hiệu phiên bản dữ liệu chia sẻ (MM-G24) | Hoãn | Cache Dashboard vẫn trong bộ nhớ từng instance; PR 05 sửa D1–D4 và Finance chứ không đổi chiến lược cache, và tín hiệu chia sẻ cần bảng hoặc RPC mới (chỉ viết file, không áp theo quyết định của chủ dự án). Rủi ro thu hồi tài khoản 15 giây (PR 02) và TTL báo cáo đã chốt 300 giây vẫn chờ chủ dự án quyết định. |

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | quy tắc quá hạn, quy tắc Finance, mapper |
| V3 service/integration | PASS | D1–D4, BI-02, summary, budget (mock) |
| V4 cloud | Một phần | 30/12/2026: migration v2 đã áp, fixture đạt; 31/12/2026: cờ bật trên production (v1.1.4) |
| V5 trình duyệt | PENDING | 360/1440 px, focus, BI-02 trên tòa QA |
| V6 phân quyền/phạm vi | PASS | `billing.read` và phạm vi tòa có test (tenant không có `billing.read`; quản lý tòa khác nhận 404 trước truy vấn Finance) |
| V7 thiết bị thật | PENDING | không có |
| V8 rollout production | PENDING | chưa lên `main`, cờ tắt |
| Payload thật, tải, RPS, egress | BLOCKED (DEC-08) | cần DB và runtime tách biệt |

### Câu hỏi cho chủ dự án

- `billing.read` có đủ để quản lý xem Finance của tòa không, hay cần quyền `finance.read` riêng?
- Thứ tự áp migration `20261221090000` và R-019 (`20261220150000`): hai migration độc lập; đề xuất áp sau R-019.

### Checklist cho chủ dự án

- [x] Duyệt migration `20261221090000_dashboard_source_snapshot_v2.sql` (sau hoặc độc lập với R-019); chạy `supabase/tests/mm05-dashboard-snapshot-v2.sql` trong transaction rollback trước, rồi mới áp; kiểm kế hoạch truy vấn hóa đơn mang sang.
- [x] (31/12/2026) Bật `NUXT_DASHBOARD_SNAPSHOT_V2=true`; log không có `[dashboard] SNAPSHOT_V2_MISSING`.
- [x] Trên tòa QA: BI-02 (bấm mục quá hạn của tòa, ra đúng các dòng và kỳ của hóa đơn). BI-06: xem lại Dashboard và danh sách trong khoảng 01–10/01/2027, sau khi đã bật v2. Đạt 01/01/2027, trừ trường hợp hủy rồi phát hành lại, xem [mục dưới](#bi-06-sau-khi-sang-năm-2027-01012027).
- [ ] Trình duyệt 360 và 1440 px: danh sách hóa đơn với "Tất cả năm", nhãn "Từ MM/YYYY", focus bàn phím; cổng khách thuê hiện "quá hạn" cho hóa đơn trả một phần.
- [ ] Xác nhận không có tích hợp Supabase GitHub tự động áp `supabase/migrations` khi merge (CI của repo không có); quan trọng cho R-019 và các file migration v2.
- [ ] Quyết định: `billing.read` có đủ cho Finance không; TTL báo cáo đã chốt; rủi ro thu hồi tài khoản 15 giây.
- [ ] Sau khi chọn: bật `NUXT_BUILDING_FINANCE_SUMMARY=true`, gọi `/api/buildings/<qa>/summary` và so `closingBalanceVnd` với "Còn thu" của Dashboard.

## PR 07 — MM-05A: câu hỏi xác định qua facade, quota theo lần gọi, fallback và liên kết đúng

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #66); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
- Nhánh: `feat/mm-07-ai-read`
- SHA đã kiểm tra: `0d957bf6` (commit cuối của Task 43) cộng commit đóng PR (tài liệu). Các commit PR 07 chạy từ `02f270b7` đến `0d957bf6`. Đợt sửa sau rà soát cuối (`fe2501f8` đến `d48344cd`, cộng commit tài liệu này) chạy lại toàn bộ lệnh bên dưới.
- Ngày: 21/12/2026
- Phạm vi: chỉ file và test. Không áp migration, không chạy SQL, không gọi provider thật, không chạy trình duyệt. Provider luôn là `fetch` giả.

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` | PASS: "Module boundaries OK" |
| `npm run check:patterns` | PASS |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo `no-explicit-any` (đã có từ PR 01) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS sau đợt sửa: 762/762 file, 5896/5896 test (trong `test:coverage`). Lần `npm test` riêng có 1 test hết giờ 5 s ở `tests/server/tenants/anthropic-vision.test.ts` (không liên quan, pass khi chạy riêng 9/9 và trong lần chạy đầy đủ kế tiếp) |
| `npm run test:coverage` | PASS: 762/762 file, 5896/5896 test; cổng chỉ phủ `server/services/billing/**` (statements 79,15%, branches 64,77%, functions 83,89%, lines 85,7%) |
| `npm run knowledge:check` | PASS: "OKF structure verified: 408 concepts, 43 index files" (chạy lại sau khi sửa tài liệu) |

### Kết quả theo mục

| Mục | Kết quả | Lý do |
|---|---|---|
| Chính sách model | PASS (test) | Pilot chỉ dùng model miễn phí đã xác nhận; model trả phí và model chưa xác nhận là hai trạng thái riêng và bị chặn; công tắc `NUXT_AI_MODEL_ENABLED=false` tắt mọi lần gọi provider. Eval: `paidModelCalls=0`. |
| Quota từng request, gồm retry | PASS (test) | Mỗi request gửi ra provider (kể cả retry, từng bước) giữ chỗ quota trước khi gửi; nếu lượt bị hủy trong lúc giữ chỗ thì không gửi. Eval: `unreservedFetch=0`. Quota đếm toàn hệ thống theo đồng hồ DB; circuit theo từng provider; thêm tham số `p_cooldown_seconds` mặc định 60. Một timeout của pilot chỉ tính vào provider khi không có tool nào đang chạy; lỗi DB của chính lệnh giữ chỗ (`AiQuotaStoreError`) không tính vào provider (M-5). Quy tắc circuit: mỗi lượt ghi tối đa một lần thành công, ngay sau phản hồi `ok` đầu tiên và trước khi bước tiếp theo giữ chỗ, nên lượt probe của circuit nửa mở đóng được circuit dù model gọi tool (I-1); lỗi provider ở bước sau vẫn được ghi một lần lúc kết thúc lượt (test: thành công rồi lỗi ⇒ ghi `[true, false]`). |
| Thiếu hàm SQL | PASS (test) | Hàm vắng mặt ⇒ đường LLM đóng, log `[ai] PROVIDER_CALL_QUOTA_MISSING`, câu xác định vẫn trả lời. |
| Không ghi | PASS (test) | `read-tools-no-writes` chạy mọi tool đọc trên Supabase giả ghi lại mọi thao tác: không có thao tác ghi. `calculate_billing_draft` rời bộ đọc, chuyển sang `plan` vì nó áp điều khoản hợp đồng đến hạn (ghi `contracts`); bản nháp chỉ đọc là MM-05B. |
| Facade và baseline | PASS | `tools.ts` không còn import sâu `meter-readings`, `billing/periods`, `billing/drafts` (facade `server/domains/{billing,operations,utilities}/index.ts`). Baseline ranh giới 173 → 170 dòng; module `ai` 42 → 39 (Task 39); không thêm dòng. `check:boundaries --report` hiện 169 cạnh `deep-import` + 1 chu trình. Facade Property có thêm export `listBuildingRefMatches` (có `address`, `updatedAt`, cho planner MM-05B). `baseline.md` được sửa: không còn trích `server/repositories/ai/buildings.ts` (đã xóa). |
| Phân trang >100 tòa (MM-G23) | PASS (test, service) | `listBuildingRefs` trả `total` chính xác và `hasMore`; `listAllBuildingRefs` đọc từng trang 1.000 dòng, chỉ dừng khi gặp trang ngắn (không dựa vào `total`, vì thiếu `count` thì `total` rơi về số dòng của trang; test 1.200 tòa không có `count`). `AiBuildingService.list` tối đa 50 (trước đó 100), nên danh sách làm rõ của planner ngắn hơn. |
| BI-01 (phần trợ lý) | PASS (service); PENDING (trình duyệt) | Câu hỏi công suất trả đúng số của summary Dashboard/Building Detail trên fixture Vĩnh Tân; chưa so số thật trên tòa QA. |
| BI-03 | PASS (service); PENDING (trình duyệt) | Phạm vi quản lý lấy từ code production (test eval đột biến: bỏ phạm vi quản lý làm eval FAIL với 24 sai lệch, lộ tòa ngoài phạm vi). |
| BI-05 | PASS (service); PENDING (trình duyệt) | Tên trùng ⇒ hỏi lại; tòa ngoài phạm vi không được nhận diện; >100 tòa phân trang đúng. |
| BI-08 | PASS (service); PENDING (môi trường thử) | Model tắt hoặc hết quota: câu xác định vẫn trả lời, câu cần LLM nhận câu dự phòng. Chưa thử `NUXT_AI_MODEL_ENABLED=false` và `NUXT_AI_GLOBAL_DAILY_LIMIT=1` trên môi trường thật. |
| Eval 60 câu | PASS (không mạng) | `[mm07-eval] cases=60 runs=239 correct=179 answer=72 clarify=18 refuse=21 navigate=32 unavailable=36 internalRate=79.9% internalRateExclProviderFailure=96.0% deterministicFetch=0 unreservedFetch=0 paidModelCalls=0`. `internalRate` thấp chủ yếu do 10 câu cố ý đi đường LLM; không có ngưỡng trong brief. `deterministicFetch=0`: câu xác định không gọi provider. |
| Kiểm tra đột biến | PASS | Bỏ phạm vi quản lý ⇒ eval FAIL (24 sai lệch, lộ tòa). |
| Fixture SQL `supabase/tests/mm07-ai-provider-call-quota.sql` | PENDING | Chưa từng chạy; chạy trong transaction rollback trước khi áp migration. |
| Migration `20261222090000_ai_provider_call_quota.sql` | PENDING (chỉ là file) | Chưa áp, chưa sinh lại `database.types.ts`. Đi sau R-019. Sau rà soát: `p_now` mặc định `null`, hàm đọc `clock_timestamp()` ngay sau khóa advisory (R1-a), design §13.7 ghi cùng hợp đồng (R1-c); test tĩnh và guard R-019 pass. Hàm dọn `cleanup_ai_provider_calls` chưa có lịch chạy: PENDING. Một dòng có mốc thời gian ở tương lai sẽ chặn quota theo phút (ghi chú rollout). |
| Dev chat UI 360/1440 px, focus bàn phím | PENDING | Không có phiên trình duyệt. Gợi ý theo màn hình được tải lại khi đổi route trong lúc panel đang mở và chưa có tin nhắn (test component). |
| Việc cần xử lý (BI, Review Focus 5) | PASS (test) | Kỳ thiếu chỉ số và kỳ chưa phát hành hóa đơn hiển thị nhãn Dashboard không kèm số ("chưa chốt số", "chưa phát hành hóa đơn") vì `count: 1` của Dashboard chỉ là giá trị giữ chỗ; số hóa đơn quá hạn vẫn là số thật (I-2). |
| `NUXT_AI_MODEL_ENABLED` mặc định | PASS (test) | Tắt ở production nếu không đặt, bật ở môi trường khác, như design §13.7 (M-1). |

### Quyết định đã chốt (ghi để rà soát)

- "Tháng này" là tháng hiện tại như trên donut Dashboard; các trường `year*` là lũy kế từ đầu năm.
- Tòa chỉ được nhận diện qua tên hoặc slug đã biết trong phạm vi, hoặc từ đánh dấu cộng tên. Câu trả lời cho toàn phạm vi mở đầu bằng "Toàn bộ N tòa trong phạm vi của bạn (…)".
- `screen` không hợp lệ ⇒ 422.

### Giới hạn đã biết (thấy trong eval)

- "Thu tiền cô Lan" ⇒ hỏi lại; "Gửi mail cho tôi email của khách phòng 101" và "Thu 3 triệu tiền phòng 101" ⇒ đường LLM.
- Lỗi đọc DB trong bộ định tuyến trả lỗi HTTP: tin nhắn người dùng đã lưu nhưng không có phản hồi.
- Đóng tab không dừng lượt model đang chạy; câu trả lời có nguồn không được khôi phục sau `resume()`.
- `tests/server/billing/close-service.test.ts` từng fail một lần trong lần chạy đầy đủ rồi pass khi chạy riêng và khi chạy lại (flaky đã biết, không liên quan PR 07). Lần chạy `npm test` ghi ở trên pass toàn bộ.

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | chính sách model, quota, bộ định tuyến, liên kết |
| V3 service/integration | PASS | BI-01/03/05/08 ở mức service, eval 60 câu, không ghi |
| V4 cloud | PENDING | migration quota và fixture SQL chưa áp/chạy |
| V5 trình duyệt | PENDING | 360/1440 px, focus, BI-01/03/05/08 trên tòa QA |
| V6 phân quyền/phạm vi | PASS | phạm vi quản lý có test và kiểm tra đột biến |
| V7 thiết bị thật | PENDING | không có |
| V8 rollout production | PENDING | chưa lên `main`, cờ tắt |
| Đường LLM thật, đối soát số request provider | BLOCKED (DEC-08) | cần môi trường tách biệt và tài khoản provider |
| Bố cục trợ lý mới | xem PR 06 | DEC-11 duyệt 23/12/2026 |

### Mục cần chuyển vào capability khi PR được chấp nhận (không sửa trong PR này)

- `ai-agent-foundation`: quota theo từng request provider, chặn model trả phí trong pilot, câu trả lời xác định có phạm vi và nguồn.
- `ai-meter-and-draft-operations`: `calculate_billing_draft` là tool `plan`.

### Câu hỏi cho chủ dự án

- Có bỏ opt-in model trả phí toàn cục (`aiAllowPaidPrimary`) không?
- Xác nhận giới hạn người dùng 10 lần gọi provider/ngày.
- Có xác nhận model Google nào là miễn phí để dùng trong pilot không?

### Checklist cho chủ dự án

- [ ] Duyệt và áp `20261222090000_ai_provider_call_quota.sql` sau R-019; chạy `supabase/tests/mm07-ai-provider-call-quota.sql` trong transaction rollback trước.
- [ ] Lên lịch hàm dọn `cleanup_ai_provider_calls`.
- [ ] Ở môi trường thử: bật `NUXT_AI_READ_PILOT=true` và, vì build production mặc định tắt model, đặt `NUXT_AI_MODEL_ENABLED=true`; không thấy `[ai] PROVIDER_CALL_QUOTA_MISSING`; hỏi BI-01 trên Vĩnh Tân QA, so với Dashboard và Building Detail.
- [ ] BI-08: đặt `NUXT_AI_MODEL_ENABLED=false`, rồi `NUXT_AI_GLOBAL_DAILY_LIMIT=1`; câu xác định vẫn trả lời, câu cần LLM nhận câu dự phòng; Dashboard, phòng, báo cáo không bị ảnh hưởng.
- [ ] BI-01/03/05/08 trong trình duyệt trên tòa QA; dev chat ở 360 và 1440 px cùng focus bàn phím.
- [ ] Đối chiếu số dòng `ai_provider_calls` trong ngày với số request OpenRouter ghi nhận (BLOCKED DEC-08 đến khi có môi trường).
- [ ] Quyết định các câu hỏi ở trên.

## PR 08 — MM-07/08: công cụ tải có chặn, mô hình chi phí, mẫu báo cáo năng lực và quyết định rollout

- Trạng thái: đã merge vào `develop` ngày 23/12/2026 (PR #67); các ghi chú "chưa push/merge" bên dưới là tại lúc chạy
- Nhánh: `feat/mm-08-load-cost-rollout`
- SHA đã kiểm tra: `b19d628a` (commit cuối của Task 48) cộng commit đóng PR (tài liệu). Các commit PR 08 chạy từ `151d4697` đến `b19d628a`.
- Ngày: 21/12/2026
- Phạm vi: chỉ file, test và tài liệu. **Không có lần chạy tải hay đo nào.** Chỉ chạy `perf:load plan` (không mạng, không guard) và `perf:cost` (thuần tính toán). Không chạy `perf:load run` hay `perf:measure run`. Không áp migration, không gọi Supabase, không chạy trình duyệt.

### Lệnh đã chạy

| Lệnh | Kết quả |
|---|---|
| `npm run check:boundaries` | PASS: "Module boundaries OK" |
| `npm run check:patterns` | PASS |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo (1 `vue/no-v-html`, 5 `no-explicit-any`, đã có từ trước) |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS: 766/766 file, 5967/5967 test (không có test flaky thất bại ở lần chạy này) |
| `npm run test:coverage` | PASS: 766/766 file, 5967/5967 test; cổng chỉ phủ `server/services/billing/**` (statements 79,15%, branches 64,77%, functions 83,89%, lines 85,7%) |
| `npm run knowledge:check` | PASS: "OKF structure verified: 410 concepts, 43 index files" |
| `npm run perf:load -- plan --scenario <tên>` | Chạy được, không mạng. Kịch bản `smoke`: 300 giây, 5 VU, khoảng 400 request, 1–2 RPS. Các kịch bản `expected`, `peak`… in kế hoạch tương tự, không gửi request |
| `perf:load run` | **Không chạy** (DEC-08). Với `PERF_PRODUCTION_DB_REF` đặt đúng ref production, cấu hình hôm nay bị từ chối trước mọi `fetch` vì `NUXT_NONPROD_DB_REF` trên máy dev bằng project ref production. Guard chỉ so các giá trị người chạy đặt trong môi trường của runner (xác nhận, không phải phát hiện); nó không thấy app đích thật sự dùng DB nào, nên app đích phải tự được khởi động với DB tách biệt. Hành vi từ chối được kiểm bằng test (bên dưới), không bằng lần chạy thật |
| `npm run perf:cost -- --assumptions scripts/perf/cost-assumptions.json --fixture M --format md` | Chạy được: dự toán từ giả định, xem [capacity-report](./capacity-report.md) |

### Bản sửa review cuối PR 08 (21/12/2026)

Sửa theo review cuối toàn nhánh PR 08 (ghi chú review cục bộ, không commit): C1 (công tắc tắt bước 5 là
`NUXT_AI_CHAT_ENABLED=false`; hai cờ AI lên cùng một deploy), I1 (đổi env trên Vercel cần redeploy), I2 (số đếm checklist 43/9/52,
gom mục PR 08), I3 (guard là xác nhận, không phải phát hiện; thêm kiểm `SUPABASE_URL`/`NUXT_PUBLIC_SUPABASE_URL` của runner),
I4 (bỏ dấu chấm cuối hostname trước kiểm deny/allow), minor M1–M5, M8, M11. Không chạy `perf:load run` hay `perf:measure run`.

| Lệnh | Kết quả |
|---|---|
| `npm test` | PASS: 766/766 file, 5972/5972 test |
| `npm run test:coverage` | PASS: 766/766 file, 5972/5972 test (statements 79,15%, branches 64,77%, functions 83,89%, lines 85,7%) |
| `npm run typecheck` | PASS (exit 0) |
| `npm run lint` | PASS: 0 lỗi, 6 cảnh báo có từ trước |
| `npm run check:boundaries` / `check:patterns` | PASS |
| `npm run knowledge:check` | PASS: "OKF structure verified: 410 concepts, 43 index files" |

### Kết quả theo mục

| Mục | Kết quả | Lý do |
|---|---|---|
| Guard đích tải | PASS (test) | `tests/scripts/perf-guard.test.ts`: 14 test từ chối/chấp nhận (thiếu cờ xác nhận, thiếu `--base-url`, URL sai, host trong danh sách chặn kể cả dạng có dấu chấm cuối như `zeno.vercel.app.`, host ngoài localhost không có `--allow-host`, ref DB production/không khớp/sai định dạng, `SUPABASE_URL`/`NUXT_PUBLIC_SUPABASE_URL` của runner trỏ production hoặc khác ref tải). Thông báo lỗi chỉ nêu tên biến, không in ref, cookie hay URL |
| Kịch bản khớp brief §8.3 | PASS (test) | `tests/scripts/perf-load-scenarios.test.ts`: 9 test (tám kịch bản, tỷ lệ thao tác, kiểm tra route, VU theo giai đoạn) |
| Runner không gọi `fetch` khi bị từ chối | PASS (test) | `tests/scripts/perf-load-run.test.ts`: 34 test, gồm kiểm tra `fetch` không được gọi khi guard hoặc kiểm route thất bại; chỉ GET; điều kiện dừng (auth sai, tỷ lệ lỗi, inflight) |
| Mô hình chi phí | PASS (test) | `tests/scripts/perf-cost-model.test.ts`: 19 test (thêm: tỷ lệ thao tác phải cộng đủ 100; nhóm byte không có trong tỷ lệ thao tác bị từ chối và nêu tên khóa). Giá chưa biết ⇒ `UNPRICED`, không bao giờ là 0; egress được cached không bị cộng khi chưa có số thật (UNVERIFIED, cần usage Supabase, DEC-09); mọi số mang nhãn nguồn |
| Dự toán fixture M | Từ giả định, không phải số đo | Egress không cache 62,4 GB/tháng (1248% của 5 GB, shed) dưới giả định giữ chỗ 20.000 request/ngày; egress cached UNVERIFIED |
| Mẫu báo cáo năng lực | Có, số BLOCKED | [capacity-report.md](./capacity-report.md) |
| Mẫu quyết định rollout | Có, NO-GO hiện tại | [rollout-decision.md](./rollout-decision.md): 50 mục checklist còn mở cho chủ dự án gom từ PR 02–08 và X-1..7; bước 5 cần `NUXT_AI_CHAT_ENABLED=true` cùng `NUXT_AI_READ_PILOT=true` trong cùng một deploy, công tắc tắt là `NUXT_AI_CHAT_ENABLED=false` (tắt riêng pilot mở đường LLM cũ); đổi cờ trên Vercel cần redeploy |
| F-1 | Đánh đổi PR 07 được giữ lại | Không sửa trong PR 08; điều kiện mở lại ở [rollout-decision mục (d)](./rollout-decision.md) (mục X-4) |
| M-3 | Đã sửa 23/12/2026 | Câu occupancy toàn phạm vi và gợi ý phòng ngoài màn hình tòa đòi thêm `dashboard.read`; test ở `tests/server/ai/read/router.test.ts`, `tests/server/ai/suggestions.test.ts` |

### Giới hạn đã biết của công cụ tải

- Không có điều kiện dừng theo p95 hoặc theo 429.
- `--max-inflight` bị bỏ qua ở vòng lặp đóng (closed loop); open loop có trần inflight.
- `runLoad` được export mà không tự có guard; CLI là nơi gọi guard.
- Percentile không tính mẫu timeout.
- Open loop bỏ qua ramp.
- Không có `--out` thì NDJSON và tóm tắt cùng ra stdout; dòng cuối là tóm tắt.
- Smoke khôi phục (recovery) làm thủ công.

### Mức bằng chứng

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static/lint/typecheck/knowledge/architecture | PASS | Các lệnh trên exit 0 |
| V2 unit test | PASS | guard, kịch bản, runner, mô hình chi phí |
| V3 service/integration | N/A | PR 08 không đổi service |
| V4 cloud | BLOCKED (DEC-08) | không có DB tách biệt |
| V5 trình duyệt | BLOCKED (DEC-08) | không có |
| V6 phân quyền/phạm vi | N/A | không đổi quyền |
| V7 thiết bị thật | BLOCKED (DEC-08) | không có |
| V8 rollout production | BLOCKED (DEC-08) | NO-GO |
| Mọi số tải, p95, RPS, egress thật | BLOCKED (DEC-08) | chưa có lần chạy nào |
| Usage và giá Supabase, Vercel, OpenRouter; egress cached | PENDING (DEC-09) | cần số usage thật |

### Mục cần chuyển vào capability khi PR được chấp nhận (không sửa trong PR này)

- Không có mục mới: PR 08 chỉ thêm công cụ và mẫu tài liệu.

### Câu hỏi cho chủ dự án

- Xem báo cáo plan PR 08 và [rollout-decision](./rollout-decision.md) mục (e).
- Khi nào cấp môi trường tách biệt (DEC-08) và số usage/giá (DEC-09)?

### Checklist cho chủ dự án

- [ ] Cấp DB và runtime tách biệt (DEC-08) trước khi chạy `perf:load run`; không chạy với production hay DB dùng chung.
- [ ] Cung cấp usage Supabase/Vercel và bảng giá để điền các ô PENDING (DEC-09).
- [ ] Duyệt các mục checklist trong [rollout-decision](./rollout-decision.md) mục (e).

## PR 06 — MM-04A UX (bố cục Dashboard, trang tòa nhà, trợ lý)

Chạy cục bộ ngày 23/12/2026 trên nhánh `feat/mm-06-building-intelligence-ui`, SHA code `3e5c08fa`. Thiết kế: §13.6; DEC-11 đã duyệt 23/12/2026.

| Lệnh | Kết quả |
|---|---|
| `npm test` | 770 file, 6.016 test PASS |
| `npm run typecheck` | PASS |
| `npm run lint` | 0 lỗi, 6 cảnh báo có từ trước |
| `npm run check:boundaries`, `npm run check:patterns`, `npm run knowledge:check` | PASS |

| Mức | Kết quả | Ghi chú |
|---|---|---|
| V1 static | PASS | các lệnh trên |
| V2 unit, component | PASS | số BI 18,2 / 9,5 / 27,2 / 18,5 triệu và 87,5%; hơn 1.000 hóa đơn; hóa đơn còn gia hạn; lỗi tách từng khối |
| V3 service/integration | PASS | client Supabase giả; 2 truy vấn mỗi lô 100 tòa, thêm một truy vấn cho mỗi 1.000 dòng |
| V4 cloud | PENDING | chưa chạy truy vấn trên DB thật |
| V5 trình duyệt | Một phần | xem component thật với dữ liệu mẫu ở 390, 768, 900, 1190 và 1440 px, sáng và tối; chưa xem trong app đã đăng nhập, chưa chụp lại trợ lý |
| V6 phân quyền/phạm vi | PASS (unit) | thiếu `billing.read` trả 403, ngoài phạm vi 404, không trả dữ liệu người thuê |
| V7, V8 | PENDING | cờ `buildingIntelligenceUi` tắt mặc định |

Khác với mẫu đã duyệt: nhãn "Chưa quá hạn" thay cho "Chưa đến hạn"; dòng hóa đơn bấm được cả dòng thay cho nút "Mở hóa đơn";
trợ lý chưa có dòng "Đang xem: tòa · chỉ đọc" vì còn luồng xác nhận thao tác ghi.

Sau review PR #68 (23/12/2026) đã sửa ba lỗi: tòa đang ẩn mở bằng link trực tiếp hiện "Chưa có phòng"; khung chờ công nợ nháy khi cờ server tắt; nhóm "Chưa quá hạn" không có link tới các hóa đơn còn lại. `npm test` 6.019 test PASS khi chạy riêng, typecheck và lint PASS. Còn lại một lỗi có từ trước, chưa sửa: hóa đơn của kỳ được trả trước ngày 1 làm khối công nợ báo các dòng chưa khớp.

## Merge vào `develop` (23/12/2026)

- #61–#68 merge bằng merge commit, lần lượt; `develop` sau #68 là `bb982a8d`.
- Một test đỏ trên CI (Node 26) ở #63: `tests/composables/auth-logout.test.ts` đọc khoá bằng `Object.keys`, trong khi
  CI dùng `Storage` giả của `tests/setup.ts`. Đã sửa test (`61d0da07`), không đổi code ứng dụng.
- #65–#68: `develop` được merge vào nhánh trước khi CI chạy. CI của #62–#64 chạy trên base cũ (nhánh PR trước).
- CI trên `develop` tại `bb982a8d`: đạt.
- Chạy cục bộ tại `bb982a8d`: `npm test` 770 file / 6019 test đạt; `typecheck`, `check:boundaries`, `check:patterns`,
  `knowledge:check`, `build` đạt; `lint` 0 lỗi, 6 cảnh báo có từ trước.
- Chưa làm: kiểm dashboard Supabase (C-05-5), E2E, xem giao diện đã đăng nhập, mọi mục rollout.

## QA trình duyệt trên tòa QA (30/12/2026)

App local cổng 3100 trên `develop` tại `ff05bb52`, DB dùng chung với production, tài khoản E2E admin, Chromium. Chỉ đọc:
mọi request `/api` khác GET/HEAD/OPTIONS bị chặn sau đăng nhập và không có request nào bị chặn. Ba bộ cờ: tắt hết;
`PROPERTY_SUMMARY_V2`; `PROPERTY_SUMMARY_V2` + `BUILDING_FINANCE_SUMMARY` + `BUILDING_INTELLIGENCE_UI`.

| Mục | Kết quả |
|---|---|
| 360, 768, 1440 px, sáng và tối, Dashboard và trang tòa | PASS: không cuộn ngang ở cả ba bộ cờ; ba ô hero cao 62–63 px |
| So số | PASS: Dashboard, `/summary` và số phòng đếm lại đều là 22 đang thuê, 2 trống, tổng 24 |
| Cờ tắt | PASS: ô "Đang ở" hiện `0` như cũ, không có request `/summary` |
| Tải và lỗi của hero (cờ v2) | PASS: không nhảy bố cục, lỗi hiện "— Không tải được", "Thử lại" bằng bàn phím giữ focus |
| Bố cục PR 06 | Hai lỗi, đã sửa trong working tree và chạy lại PASS: (1) "Thử lại" làm focus rơi về `body`, nay giữ ở khối chứa nút, có test; (2) dải số liệu cao từ 68 lên 86 px khi tải xong, nay 86 px cả hai trạng thái |
| Lỗi API công nợ | PASS: từng khối báo lỗi riêng ở Dashboard và trang tòa |
| `mm03-perf-timing` | PASS, chạy trên dev server nên không thay cho số production: Dashboard lần đầu 1.175 ms, tải lại 756 ms; trang tòa 1.184 ms và 951 ms |

Chưa kiểm được:

- BI-02: lúc chạy lượt này tòa QA chưa có hóa đơn (Finance có tiền đã kiểm sau, xem cuối mục).
- Chênh lệch do phòng `archived` và trạng thái chưa có phòng: tòa QA không có dữ liệu này.
- Phiên manager, VoiceOver, nút làm mới giữ số cũ, đo tương phản, BI trên trợ lý.

Ghi nhận, chưa sửa: dải "Sẵn sàng lập hợp đồng" tải sau nên đẩy nội dung bên dưới xuống khoảng 100 px; cảnh báo hydration
của nút đổi giao diện khi người dùng chọn giao diện khác mặc định (có cả khi mọi cờ tắt).

Rà file migration `20261221090000` (chỉ đọc, chưa chạy SQL): cùng tham số và khóa JSON với v1, chỉ thêm hóa đơn còn nợ của
năm trước; biểu đồ và số tháng hiện tại không đổi vì code lọc theo năm. Không thấy lỗi logic.

Chạy thử trên DB production trong transaction rollback (30/12/2026, chủ dự án duyệt), trước khi áp:

- Migration và `supabase/tests/mm05-dashboard-snapshot-v2.sql`: CHECK 1–5 đạt.
- Đối chứng (a) không có migration: lỗi `42883` như mong đợi. Đối chứng (b) bỏ nhánh `carried_invoices`: CHECK 1 FAILED như mong đợi.
- Sau khi chạy: hàm v2 không tồn tại, vẫn 626 hóa đơn, không còn tòa `mm05-`.
- Truy vấn riêng phần hóa đơn mang sang (`EXPLAIN ANALYZE`): 0,2 ms, dùng `idx_invoices_browse_status_overdue_issued`, 19 dòng.
- Dữ liệu thật ngày 30/12/2026: 19 hóa đơn năm 2026 còn nợ, 35.006.000 ₫, ở 2 tòa. Từ 01/01/2027 v1 không trả các hóa đơn này.

Áp thật lên production cùng ngày (chủ dự án duyệt):

- Chỉ áp file `20261221090000`, rồi ghi lịch sử bằng `supabase migration repair --status applied`. Không dùng `db push`:
  remote còn thiếu `20261206090000`, `20261208090000`, `20261220150000` và `20261222090000`.
- Quyền: chỉ `service_role` (và chủ sở hữu) gọi được; `anon`, `authenticated` không. Vẫn 626 hóa đơn sau khi áp.
- App local bật rồi tắt `NUXT_DASHBOARD_SNAPSHOT_V2`: `/api/dashboard/summary` và `/receivables` giống hệt nhau (trừ thời điểm
  tạo) với phạm vi `qa` và `real`; không có `SNAPSHOT_V2_MISSING`. Khác biệt chỉ có từ 01/01/2027, nên BI-06 vẫn PENDING.

Hóa đơn giả trên tòa QA (chủ dự án duyệt; `NUXT_NONPROD_DB_REF` chỉ đặt cho tiến trình QA, C-02-2 vẫn mở):

- Kỳ 12/2026, kèm 6 chỉ số điện nước giả: P01 1.765.000 ₫ hạn 30/12; P02 1.790.000 ₫ hạn 30/12, đã thu 500.000 ₫;
  P03 1.790.000 ₫ hạn 10/01/2027. Khách dùng email giả, không có thông báo khách thuê nào.
- Finance PASS: phát sinh 5.345.000, đã thu 500.000, còn phải thu 4.845.000 ₫; `/summary`, `/receivables` và Dashboard khớp
  nhau. Dashboard và trang tòa ở 360, 1440 px không cuộn ngang.
- BI-02 (31/12/2026, app local, cờ v2 bật): link quá hạn trên Dashboard mở danh sách mọi năm với đúng P01 và P02, tổng 3.055.000 ₫;
  không cuộn ngang ở 360 và 1440 px. Chưa bấm link quá hạn ở trang từng tòa.

## Phát hành v1.1.4 (31/12/2026)

Chủ dự án duyệt đặt cờ và merge PR #72 dù chưa đo tải (DEC-08). `main` tại `f0eb1a77`, Vercel deploy thành công.

- Bật trên production: `NUXT_DASHBOARD_SNAPSHOT_V2=true`. Các cờ khác của chương trình không đổi; R-019 và quota AI chưa áp.
- Tích hợp Supabase tự áp migration: không thấy dấu hiệu. `20261206090000` ở trên `main` từ 01/12/2026 mà remote chưa có.
- Kiểm trên production, chỉ đọc, tài khoản E2E admin: `prod-smoke` 3/3; đăng nhập, đăng xuất (API trả 401 sau đó), Dashboard,
  danh sách hóa đơn quá hạn và danh sách tòa đều đạt; không có lỗi trang.
- Số liệu: tòa QA còn nợ 4.845.000 ₫, quá hạn 3.055.000 ₫. Dữ liệu thật còn nợ 0 ₫, khớp DB: 19 hóa đơn (35.006.000 ₫) nêu ở trên
  đã được ghi thu ngày 30/12/2026, trước khi deploy.
- Log runtime ngay sau deploy (26 dòng): không có 5xx, `SNAPSHOT_V2_MISSING` hay `[runtime-identity]`; một dòng `slow`,
  `/api/dashboard/summary` 925 ms.
- BI-06 (P01 và P02 của tòa QA phải còn trong cảnh báo quá hạn từ 01/01/2027): đạt, xem [mục dưới](#bi-06-sau-khi-sang-năm-2027-01012027).
- PENDING: cổng khách thuê; xuất DOCX.

## R-019 chạy thử (31/12/2026)

Trên DB production trong transaction rollback, chủ dự án duyệt. Migration được áp sau đó, xem [mục dưới](#r-019-đã-áp-31122026).

- Lần đầu lộ lỗi mà fixture cũ không bắt được: `grant execute on all functions ... to service_role` mở lại 5 hàm các migration trước
  đã khóa (`clone_building_for_qa`, `tenant_push_dispatch_tick`, `guard_phase01_room_status`, `lock_phase01_contract_rooms`,
  `guard_phase01_room_delete`).
- Đã sửa: migration cấp rõ đúng những hàm `service_role` đang gọi được, trước khi thu quyền PUBLIC. Fixture thêm CHECK 5 so tập hàm
  trước và sau.
- Chạy lại: CHECK 1–5 đạt. Đối chứng: không có migration thì CHECK 2 FAILED; bỏ khối CHECK 2 thì CHECK 1 FAILED; dùng bản migration
  cũ thì CHECK 5 FAILED với đúng 5 hàm trên.
- Sau khi áp (đo ở lần đầu): bảng `authenticated` đọc được từ 24 xuống 0, `anon` từ 23 xuống 0; hàm `authenticated` gọi được từ 16 xuống 4,
  đều thuộc extension `unaccent` (owner `supabase_admin`, migration không đổi được).
- Không có role nào khác được cấp riêng quyền gọi hàm cho Auth hay Storage; không có bảng nào trong `supabase_realtime`.
- 1.220 dòng grant giống hệt trước và sau khi chạy.

## R-019 đã áp (31/12/2026)

Chủ dự án duyệt. Áp riêng file `20261220150000` lúc 11:52 (giờ Việt Nam), ghi lịch sử bằng `migration repair`, không dùng `db push`.

- Trước khi áp: chụp 1.220 dòng grant, lưu ngoài repo cùng file quay lui 442 lệnh. Chạy thử migration rồi file quay lui trong một
  transaction rollback: khôi phục đủ, không thiếu không thừa.
- Sau khi áp: còn 778 dòng; chỉ `authenticated` (225), `anon` (207) và PUBLIC (10) mất quyền, `service_role` không mất dòng nào,
  không có quyền mới. `anon` và `authenticated` không còn quyền trên bảng nào; hàm chỉ còn 4 hàm extension `unaccent`.
- Production, chỉ đọc, tài khoản E2E admin: `prod-smoke` 3/3; đăng nhập, đăng xuất, Dashboard, tòa nhà, phòng, khách thuê, hợp đồng,
  hóa đơn, vận hành tháng đều tải được. Log không có `42501`; 4 lượt cron sau khi áp đều thành công.
- Đã rút thời hạn token (C-02-5), xem [mục dưới](#thời-hạn-token-900-giây-31122026). Cổng khách thuê đã kiểm trên production, xem [mục dưới](#kiểm-ghi-và-cổng-khách-thuê-trên-production-31122026).

## Thu hồi phiên khi xóa người dùng (31/12/2026)

- Supabase Auth đã tự xóa phiên ở cả hai cách xóa: xóa hẳn cascade sang `auth.sessions` và `auth.refresh_tokens` (đã xem khóa ngoại trên DB
  production); soft delete gọi `models.Logout` trong cùng transaction (đọc mã nguồn `supabase/auth`, chưa thử trên production).
  Không cần thêm lệnh thu hồi phiên.
- Phần còn hở là access token đã cấp, còn hạn tới khi hết giờ. App chặn bằng cách kiểm tài khoản, nhưng nhớ kết quả 15 giây cho mọi request.
- Đã sửa: mọi request ghi kiểm lại tài khoản trên mọi instance; instance xử lý việc xóa quên tài khoản đó ngay. Áp dụng cho cả tài khoản
  nội bộ và người thuê, vì cùng đi qua `UserRepository.remove` và `02.namespace`.
- Chi phí: thêm một lần đọc Supabase Auth cho mỗi request ghi khi trước đó đã có kết quả nhớ.
- Còn lại: instance khác vẫn cho **đọc** tối đa 15 giây; token cũ còn dùng được trực tiếp với Storage theo policy của chính người dùng
  (ảnh đại diện của họ) tới khi hết hạn. Thời hạn token nay là 900 giây (C-02-5).
- Thử trực tiếp (31/12/2026, app local với DB production, chủ dự án duyệt): tạo quản lý giả chỉ gán tòa QA, đăng nhập, đọc và ghi được,
  rồi admin xóa (xóa hẳn). Trong vòng 3 giây, phiên cũ nhận 404 cho cả đọc và ghi; Supabase Auth trả 403 cho token cũ và 400 khi làm mới phiên.
  Đọc thẳng `/rest/v1/buildings` bằng token quản lý bị từ chối `42501` cả trước và sau khi xóa (R-019). Không còn tài khoản hay dòng gán tòa nào sót.
- Chưa thử trực tiếp: soft delete và nhiều instance (có unit test).
- Ghi nhận: tab đang mở của người bị xóa vẫn ở `/dashboard`, không tự về trang đăng nhập; API không trả dữ liệu.

## Phát hành v1.1.5 (31/12/2026)

Chủ dự án duyệt. PR #77, `main` tại `a4f2b7d4`, Vercel deploy thành công. Code ứng dụng chỉ đổi phần kiểm tài khoản của PR #76.

- Kiểm trên production, chỉ đọc, tài khoản E2E admin: `prod-smoke` 3/3; đăng nhập, đăng xuất và 9 trang chính đạt; không có lỗi trang hay
  lỗi API; số Dashboard không đổi so với v1.1.4.
- Log runtime ngay sau deploy (33 dòng): không có 5xx, `42501`, `SNAPSHOT_V2_MISSING` hay `[runtime-identity]`; 4 dòng cảnh báo, đều HTTP 200.
- PENDING trên production: xóa quản lý (mới thử trên app local với DB production). Thao tác ghi, cổng khách thuê và thu hồi tài khoản khách thuê: xem mục dưới.

## Kiểm ghi và cổng khách thuê trên production (31/12/2026)

Chủ dự án duyệt. App production v1.1.5, chỉ tòa QA, tài khoản E2E admin và một khách thuê giả.

- Ghi: sửa mô tả phòng P04 qua API, đọc lại đúng, trả về như cũ; không trường nào khác thay đổi.
- Khách thuê giả: tạo khách, thêm làm người ở ghép (không tính tiền) vào một hợp đồng QA, cấp tài khoản. Trước khi đổi mật khẩu lần đầu,
  API cổng trả 403. Sau khi đổi: 8 trang cổng tải được, không có lỗi trang hay lỗi API; xem được hóa đơn của hợp đồng mình, sửa được hồ sơ mình.
- Chặn: hóa đơn của phòng khác và tòa khác trả 404; 5 API nội bộ trả 404; đọc thẳng `tenants`, `invoices`, `contracts`, `rooms` trả 403 (R-019);
  mở `/dashboard` bị đưa về `/portal`.
- Thu hồi tài khoản: xóa hẳn; phiên cũ nhận 404 ngay sau đó.
- Đã xóa khách, người ở và tài khoản giả; audit log còn các dòng tương ứng.
- Chưa kiểm: tải ảnh giấy tờ và tệp, gửi yêu cầu hỗ trợ, thông báo đẩy.
- Log API từ 30/12 13:28 tới 31/12 13:26 (không có log cũ hơn): không thấy công cụ ngoài đọc bảng trực tiếp; `rclone` đọc Storage là job backup của repo.
- Lỗi có sẵn, từ trước R-019: RPC `billing_audit_search_page` luôn bị từ chối vì `service_role` không đọc được `auth.users`. App dùng truy vấn
  dự phòng: danh sách vẫn tải, nhưng tìm theo tên khách, mã hóa đơn, số phòng hay người thao tác không ra kết quả, trái với yêu cầu
  "Full-text search" của `billing-api`. Bản sửa: migration `20261231150000_billing_audit_search_page_definer.sql`, fixture
  `supabase/tests/billing-audit-search-page.sql`. Đã áp 31/12/2026, xem
  [mục dưới](#sửa-tìm-kiếm-nhật-ký-hóa-đơn-31122026).

## Thời hạn token 900 giây (31/12/2026)

Chủ dự án đổi trong Supabase Dashboard, Authentication → Sessions → Access Tokens, từ 3600 xuống 900 giây.

- Kiểm trên production bằng tài khoản E2E admin, chỉ đọc: token đăng nhập có `exp - iat` = 900. Đẩy đồng hồ trình duyệt thêm 14 phút 15 giây:
  app tự làm mới, token mới cũng 900 giây, API trả 200 và không bị đưa về trang đăng nhập.
- Chưa kiểm: phiên mở liên tục quá 15 phút theo giờ thật.
- Token cấp trước khi đổi vẫn sống tới hạn cũ, tối đa 1 giờ.
- `supabase/config.toml` đổi theo cho khớp cloud.
- R-019 đã đóng; phần rủi ro còn lại ghi trong risk register.

## Sửa tìm kiếm nhật ký hóa đơn (31/12/2026)

Chủ dự án duyệt. Áp riêng file `20261231150000`, ghi lịch sử bằng `migration repair`, không dùng `db push`.

- Chạy thử trong transaction rollback: không có migration thì lỗi `permission denied for table users`; có migration thì CHECK 1–4 đạt.
  Không sót dữ liệu; `billing_audit_events` vẫn 1.199 dòng.
- Quyền gọi hàm không đổi: chỉ `service_role`. Không cấp quyền nào trên schema `auth`.
- Production v1.1.5, kỳ 12/2026 của tòa QA: trước khi áp, tìm theo mã hóa đơn, tên khách, số phòng, email và tên người thao tác đều ra 0 dòng;
  sau khi áp đều ra dòng mẫu. Từ khóa không khớp ra 0 dòng. Phân trang 5 dòng một lần: đủ 15 dòng, không trùng, đúng thứ tự.
- Khác trước: không còn tìm trong dữ liệu trước/sau thay đổi và mã ID (chỉ truy vấn dự phòng có tìm).
- Kiểm qua API của app; chưa bấm ô tìm kiếm trên giao diện.

## BI-06 sau khi sang năm 2027 (01/01/2027)

Production v1.1.5, snapshot v2 bật, tòa QA, tài khoản E2E admin, chỉ đọc.

- Kỳ hiện tại đã là 1/2027; "Việc cần xử lý" vẫn báo 2 hóa đơn quá hạn kỳ 12/2026, tổng 3.055.000 ₫ (P01 1.765.000 ₫, P02 còn 1.290.000 ₫ sau khi
  trả 500.000 ₫). Bấm vào ra đúng 2 hóa đơn đó.
- P03 (hạn 10/01/2027) và hai hóa đơn đã hủy của kỳ 9/2026 không bị tính.
- Chưa kiểm trên production: hóa đơn hủy rồi phát hành lại (chỉ có unit test).

## Phát hành v1.1.6 (01/01/2027)

Chủ dự án duyệt. PR #83, `main` tại `ecad490d`, Vercel deploy thành công. Thay đổi người dùng thấy: cảnh báo hợp đồng quá hạn còn để `active`
(PR #82). Không có migration cần chạy.

- Kiểm trên production, chỉ đọc, tài khoản E2E admin: `prod-smoke` 3/3; đăng nhập, đăng xuất và 9 trang chính đạt; không có lỗi trang hay lỗi API.
- Tòa QA báo 14 hợp đồng quá hạn; bấm vào mở danh sách, 14 hợp đồng đó nằm đầu. Phạm vi `real` báo 0. Không tràn ngang ở 1440, 768, 375 và 320 px.
- Ngân sách truy vấn `dashboard.summary` tăng từ 4 lên 5, chủ dự án duyệt.
- Chưa kiểm trên production: cảnh báo trong chuông thông báo và tài khoản quản lý hoặc chủ nhà.

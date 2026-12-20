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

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

Chưa thực hiện.

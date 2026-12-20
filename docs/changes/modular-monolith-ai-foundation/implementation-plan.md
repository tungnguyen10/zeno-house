---
type: Implementation Plan
title: "Modular Monolith AI foundation — PR 01 và PR 04"
status: draft
tags: [architecture, implementation, plan]
---

# Modular Monolith — PR 01 (MM-00) và PR 04 (MM-01/04A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PR 01 dựng công cụ kiểm tra ranh giới module và bản kiểm kê MM-00 chỉ đọc. PR 04 tạo facade Property với một quy tắc occupancy dùng chung cho Dashboard và Building Detail, rồi bật kiểm tra ranh giới trong CI.

**Architecture:** Facade `server/domains/<tên>/index.ts` ban đầu chuyển tiếp sang service cũ. Không di chuyển file. Script Node không dùng dependency (`scripts/check-module-boundaries.mjs`) gán mỗi file server cho một module, phân loại từng cạnh import và so với baseline kiểu ratchet. Occupancy là hàm thuần trong `server/domains/property/rules.ts`. Dashboard vẫn gọi RPC snapshot một lần, sau đó đếm bằng quy tắc này khi cờ `propertySummaryV2` bật.

**Tech Stack:** Nuxt 4/Nitro, TypeScript strict, Vitest (happy-dom), Node ESM scripts, Supabase (chỉ đọc trong plan này).

**Spec:** [design.md](./design.md) (đã duyệt 20/12/2026), [brief.md](./brief.md).

## Global Constraints

- Không cài dependency. Script kiểm tra chỉ dùng Node built-in, không import `typescript`: gói này chỉ có mặt gián tiếp qua dependency khác.
- Không đổi migration, RPC, grant, dữ liệu cloud hay flag production. `dashboard_source_snapshot` giữ nguyên.
- Không sửa `app/types/database.types.ts`. Không đọc `.env*`.
- Luồng page → composable → server API → service/facade → repository; API trả `{ data, meta? }` hoặc `{ error }`.
- DTO ở `app/types/**`, Zod ở `app/utils/validators/**`. Repository dùng `throwDbError`/`throwInternal`.
- Chuỗi tiếng Việt trong source phải có dấu. Không inline `<svg>`.
- Occupancy: `total` gồm bảo trì, loại `archived`; `rate = occupied/total`, `null` khi `total = 0`; nhiều tòa cộng tử và mẫu trước khi chia; trạng thái lạ vào `other` kèm cảnh báo.
- Cờ `propertySummaryV2`: `process.env.NUXT_PUBLIC_PROPERTY_SUMMARY_V2 === "true"`, mặc định tắt. Khi tắt, Dashboard và Building Detail giữ hành vi cũ.
- Task đã có trong V2 (R-019, R-021, R-022, P09-4, P02-4, P07-x) chỉ được liên kết, cập nhật tại `docs/changes/zeno-house-v2-optimization/implementation-plan.md`.
- Sửa docs xong thì chạy `npm run knowledge:check`. Commit chỉ khi được giao. Dòng cuối commit: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Import đa dòng, trong comment, hoặc trong chuỗi.** Không được tạo cạnh giả, cũng không được bỏ sót `import(...)` động. Test nằm ở Task 1.
2. **File server mới chưa được gán module.** Checker phải báo `UNOWNED` và fail, không được im lặng cho qua. Test nằm ở Task 3.
3. **Tòa có phòng archived.** Dashboard (cờ bật) và Building Detail phải ra cùng `total`. Cờ tắt thì Dashboard giữ số cũ. Test nằm ở Task 9.
4. **Manager chưa được gán tòa gọi `/api/buildings/[id]/summary`.** Phải nhận 404 như `GET /api/buildings/[id]`, không lộ số phòng. Test nằm ở Task 8.
5. **Summary lỗi tải hoặc tòa chưa có phòng.** Hero hiện "—" kèm nhãn riêng cho từng trường hợp, không bao giờ hiện `0` thay cho lỗi. Test nằm ở Task 10.

---

## PR 01 — MM-00: công cụ ranh giới và kiểm kê chỉ đọc

Nhánh: `feat/mm-00-inventory` từ `develop`.

### Task 1: Trích và phân giải import

**Files:**
- Create: `scripts/module-boundaries/imports.mjs`
- Test: `tests/scripts/module-boundaries-imports.test.ts`

**Interfaces:**
- Produces:
  - `extractImports(source: string): Array<{ specifier: string, kind: 'static' | 'dynamic' | 'reexport', typeOnly: boolean, line: number }>`
  - `resolveImport(fromFile: string, specifier: string, opts: { root: string, exists: (relPath: string) => boolean }): { type: 'file', path: string } | { type: 'virtual', name: string } | { type: 'external' } | { type: 'unresolved' }`. `path` là đường dẫn tương đối từ gốc repo, dùng `/`.

- [x] **Step 1: Viết test thất bại.** Các ca của `extractImports`:
  - `import { a } from './x'` cho ra `{ specifier: './x', kind: 'static', typeOnly: false, line: 1 }`.
  - `import type { T } from '~/types/a'` cho ra `typeOnly: true`.
  - `import {\n a,\n b\n} from '../y'` (đa dòng) cho ra `line` là dòng chứa `from`.
  - `export { x } from './z'` và `export * from './z'` cho ra `kind: 'reexport'`.
  - `await import('./lazy')` cho ra `kind: 'dynamic'`.
  - `// import x from './no'`, `/* import('./no') */` và `const s = "import x from './no'"` cho ra không cạnh nào.
  - `import './side-effect'` cho ra `kind: 'static'`.

  Các ca của `resolveImport` với `exists` giả:
  - `'~/types/a'` cho ra `app/types/a.ts`.
  - `'@/utils/x'` cho ra `app/utils/x.ts`.
  - `'~~/server/utils/db'` cho ra `server/utils/db.ts`.
  - `'../../repositories/rooms'` từ `server/services/rooms/index.ts` cho ra `server/repositories/rooms/index.ts` (thư mục được phân giải thành `index.ts`).
  - `'#imports'` và `'#supabase/server'` cho ra `{ type: 'virtual' }`.
  - `'h3'` và `'node:crypto'` cho ra `{ type: 'external' }`.
  - `'./missing'` cho ra `{ type: 'unresolved' }`.
  - Thứ tự đuôi file thử lần lượt: nguyên văn, `.ts`, `.mjs`, `.js`, `.vue`, `/index.ts`.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/module-boundaries-imports.test.ts`. Kết quả mong đợi: FAIL vì module chưa tồn tại.
- [x] **Step 3: Cài đặt.** Trước hết thay comment và nội dung chuỗi/template bằng khoảng trắng nhưng giữ nguyên ký tự xuống dòng để số dòng vẫn đúng. Sau đó quét bằng regex cho `import … from '…'`, `import '…'`, `export … from '…'` và `import('…')`. Specifier không phải chuỗi literal thì bỏ qua và trả về `kind: 'dynamic'`, `specifier: '<expr>'`. Phía `resolveImport` sẽ trả `unresolved` cho trường hợp này.
- [x] **Step 4:** Chạy lại lệnh ở Step 2. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(boundaries): extract and resolve server imports`.

### Task 2: Gán module và phân tích đồ thị

**Files:**
- Create: `scripts/module-boundaries/modules.mjs`, `scripts/module-boundaries/analyze.mjs`
- Test: `tests/scripts/module-boundaries-analyze.test.ts`

**Interfaces:**
- Consumes: `extractImports` và `resolveImport` từ Task 1.
- Produces:
  - `modules: Record<string, { entry: string | null, owns: string[] }>` (glob đơn giản: `**` và `*`), cùng `SHARED: string[]` và `ADAPTERS: string[]` (`server/api/**`, `server/routes/**`).
  - `ownerOf(path: string, config?): string | 'shared' | 'adapter' | null`: glob khớp dài nhất thắng; khớp nhiều module cùng độ dài thì ném lỗi.
  - `analyze(files: Array<{ path: string, source: string }>, opts): { edges: Edge[], unowned: string[], unresolved: Array<{ from: string, specifier: string, line: number }>, cycles: string[][] }`
  - `Edge = { from: string, to: string, fromModule: string, toModule: string, kind: 'internal' | 'public' | 'shared' | 'adapter' | 'deep-import', typeOnly: boolean, line: number }`

- [x] **Step 1: Viết test thất bại** với một cây file giả trong bộ nhớ và một config giả có hai module `a` và `b`:
  - `a` import file của chính `a` cho ra `internal`.
  - `a` import `server/domains/b/index.ts` (entry của `b`) cho ra `public`.
  - `a` import `server/services/b/x.ts` cho ra `deep-import`.
  - `a` import `server/utils/db.ts` cho ra `shared`.
  - `server/api/b/get.ts` import service của `b` cho ra `adapter`.
  - `server/api/b/get.ts` import `server/services/a/x.ts` cho ra `deep-import`, vì adapter chỉ được gọi service của module sở hữu route và entry công khai.
  - File không khớp glob nào nằm trong `unowned`.
  - `a → b` deep cộng `b → a` deep cho ra `cycles` bằng `[['a', 'b']]`, sắp xếp ổn định.
  - Cạnh `typeOnly` vẫn được phân loại như cạnh thường.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/module-boundaries-analyze.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3: Cài đặt** `analyze`. Chủ sở hữu của route adapter là module sở hữu service mà route đó import nhiều nhất. Trong `modules.mjs`, mỗi module khai báo thêm `apiRoots: string[]` (ví dụ property có `['server/api/buildings/**', 'server/api/rooms/**']`) để đặt chủ cho route. Vòng phụ thuộc tính bằng Tarjan SCC trên đồ thị module, chỉ dùng các cạnh `deep-import` và `public`. Ở bước này `modules.mjs` chỉ cần khai báo `property` theo design §5.1 và `SHARED` (`server/utils/**`, `server/plugins/**`, `server/middleware/**`, `server/types/**`, `server/assets/**`, `app/types/**`, `app/utils/**`). Task 4 sẽ điền đủ.
- [x] **Step 4:** Chạy lại lệnh ở Step 2. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(boundaries): module ownership and edge classification`.

### Task 3: CLI, baseline và báo cáo

**Files:**
- Create: `scripts/check-module-boundaries.mjs`, `scripts/module-boundaries/baseline.mjs`
- Modify: `package.json`, thêm script `"check:boundaries": "node scripts/check-module-boundaries.mjs"`
- Test: `tests/scripts/module-boundaries-baseline.test.ts`

**Interfaces:**
- Consumes: `analyze` và `modules` từ Task 2.
- Produces:
  - `compareBaseline(result, baseline: BaselineEntry[]): { newViolations: BaselineEntry[], stale: BaselineEntry[], invalid: BaselineEntry[] }`
  - `BaselineEntry = { from: string, to: string, kind: 'deep-import' | 'cycle' | 'unowned' | 'unresolved', owner: string, reason: string, removeBy: string }`. Khoá so sánh là `kind|from|to`. Với `unowned`, `to` là `''`. Với `cycle`, `from` là danh sách module nối bằng `>`.
  - CLI: không cờ thì chạy chế độ kiểm tra, exit 1 khi có `newViolations`, `stale` hoặc `invalid`. `--report` in Markdown gồm ma trận module × module (số cạnh `public`/`deep-import`), tổng cạnh hợp lệ/vi phạm/chưa phân giải và danh sách chu trình, exit 0. `--write-baseline` ghi `scripts/module-boundaries/baseline.json` từ kết quả hiện tại, với `owner: 'TBD'`, `reason: 'pre-existing at <sha>'`, `removeBy: 'MM-09'`. Phạm vi quét là `server/**/*.{ts,mjs}`.

- [x] **Step 1: Viết test thất bại** cho `compareBaseline`:
  - Vi phạm có trong baseline thì không báo.
  - Vi phạm không có trong baseline nằm ở `newViolations`.
  - Mục baseline không còn xảy ra nằm ở `stale`.
  - Mục thiếu `owner`, `reason` hoặc `removeBy`, hoặc `owner === 'TBD'` sau khi bật CI, nằm ở `invalid`. Cờ `{ allowTbd: boolean }` mặc định `true`; Task 11 tắt cờ này.
  - Ca Review Focus 2: file `unowned` mới thì `newViolations` có kind `unowned`.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/module-boundaries-baseline.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3: Cài đặt** `compareBaseline` và CLI. CLI đọc file bằng `fs` và in mỗi vi phạm theo dạng `path:line → target (kind)`.
- [x] **Step 4:** Chạy test ở Step 2 (PASS), rồi chạy `npm run check:boundaries -- --report`. Lệnh phải in ra bảng và exit 0.
- [x] **Step 5:** Commit với message `feat(boundaries): baseline ratchet and report CLI`.

### Task 4: Gán toàn bộ file server cho module và sinh baseline

**Files:**
- Modify: `scripts/module-boundaries/modules.mjs`
- Create: `scripts/module-boundaries/baseline.json`

- [x] **Step 1:** Điền `modules.mjs` cho đủ `identity-access`, `property`, `tenancy`, `leasing`, `utilities`, `billing`, `finance`, `operations` (gồm `dashboard`, `operations-report`, `profit-sharing`, `shared-expenses`), `documents`, `notifications` và `ai`. Gán theo tên thư mục trong `server/services/**`, `server/repositories/**`, `server/tasks/**`, `server/api/**`. File nào gán không chắc chắn thì vẫn gán, và ghi lý do vào mục "Gán tạm" của `baseline.md` (Task 5).
- [x] **Step 2:** Chạy `npm run check:boundaries -- --report`. Mục tiêu là `unowned` bằng 0. File chưa gán được thì giữ `unowned` và liệt kê ở Task 5.
- [x] **Step 3:** Chạy `npm run check:boundaries -- --write-baseline`, rồi `npm run check:boundaries`. Kết quả mong đợi: exit 0.
- [x] **Step 4:** Commit với message `chore(boundaries): assign server files to modules; record baseline at <sha>`.

### Task 5: `baseline.md`, bản kiểm kê MM-00

**Files:**
- Create: `docs/changes/modular-monolith-ai-foundation/baseline.md` (frontmatter `type: Baseline`, `status: draft`)
- Modify: `docs/changes/modular-monolith-ai-foundation/index.md` (thêm link)

Chỉ đọc source, migrations và `supabase/sql-editor/**`. Không truy vấn DB. Mọi mục về trạng thái cloud ghi `PENDING`.

- [x] **Step 1: Ghi SHA, ngày và đầu ra `--report`** (ma trận, tổng cạnh, chu trình) làm mẫu số cho chỉ số "Phụ thuộc".
- [x] **Step 2: Lập bảng use case** cho đúng ba đường của PR 01: Dashboard → `DashboardService.getSummary` → `dashboard_source_snapshot`; Building Detail → `/api/buildings/[id]` và các endpoint con → phòng; Assistant → từng tool trong `server/services/ai/tools.ts`, kèm cờ bật theo môi trường từ `nuxt.config.ts`. Các cột: use case, actor, route/tool/job, service, repository, RPC/bảng, owner module, test hiện có, rủi ro. Ghi `path:dòng` cho từng cạnh.
- [x] **Step 3: Lập bản đồ writer** cho các bảng `rooms`, `buildings`, `contracts`, `invoices`, `invoice_payments`, `billing_periods`. Mỗi bảng ghi writer TS (grep `.from('<bảng>')` đi kèm `insert|update|upsert|delete`), các function, trigger và cron SQL trong `supabase/migrations/**` và `supabase/sql-editor/**`, cùng module owner. Các bảng nghiệp vụ còn lại liệt kê với writer `PENDING` (mẫu số của chỉ số Ownership).
- [x] **Step 4: Trả lời câu hỏi design §7.2**: `rooms.status = 'occupied'` có luôn đi cùng hợp đồng hiệu lực không? Liệt kê mọi writer của `rooms.status` và điều kiện của từng writer. Kết luận là "khớp theo source" hoặc "có thể lệch: <đường ghi>". Phần xác minh trên cloud ghi `PENDING`.
- [x] **Step 5: Phân loại** Keep/Wrap/Refactor/New cho các thành phần trong ba use case trên. Báo số lượng theo loại.
- [x] **Step 6: Ghi quota** đang cấu hình trong source (rate limit AI, OCR 20/10/1 USD, cache Dashboard 20 giây) và mục chờ DEC-09.
- [x] **Step 7: Lập bảng MM-G01–24** ↔ R-xxx hoặc task V2, hoặc ghi "mới", theo design §8 bước 6. Thêm mục "Chưa rõ" kèm owner và mục "Gán tạm".
- [x] **Step 8:** Chạy `npm run knowledge:check` (PASS), rồi commit với message `docs(mm-00): baseline inventory`.

### Task 6: Đóng PR 01

**Files:**
- Create: `docs/changes/modular-monolith-ai-foundation/verification.md` (frontmatter `type: Verification`)
- Modify: `docs/changes/modular-monolith-ai-foundation/index.md`

- [x] **Step 1:** Chạy `npm run lint`, `npm run typecheck`, `npx vitest run tests/scripts`, `npm run check:boundaries` và `npm run knowledge:check`. Tất cả phải PASS.
- [x] **Step 2:** Ghi `verification.md`, mục PR 01: SHA, lệnh, kết quả (V1/V2 PASS; V4 cloud `PENDING` kèm lý do).
- [x] **Step 3:** Commit, push và mở PR vào `develop` khi chủ dự án giao. Mô tả PR liệt kê các kết luận của Task 5 Step 4.

---

## PR 04 — MM-01/04A: facade Property, occupancy và CI ranh giới

Nhánh: `feat/mm-04a-property` từ `develop`, sau khi PR 01 đã merge. **Điều kiện bắt đầu:** `baseline.md` đã có kết luận của Task 5 Step 4. Nếu kết luận là "có thể lệch", PR 04 vẫn chạy theo design §7.2 (chỉ cảnh báo).

### Task 7: Kiểu dữ liệu, fixture và quy tắc occupancy

**Files:**
- Create: `app/types/property.ts`, `server/domains/property/rules.ts`, `tests/__fixtures__/property/buildings.ts`
- Test: `tests/server/property/rules.test.ts`

**Interfaces:**
- Produces:
  - `app/types/property.ts`:
    - `Occupancy = { total: number, occupied: number, available: number, maintenance: number, other: number, rate: number | null }`
    - `BuildingSummary = { buildingId: string, asOf: string, dataScope: DataScope, period: string, occupancy: Occupancy | null, dataWarnings: PropertyDataWarning[] }`
    - `PropertyDataWarning = { code: 'UNKNOWN_ROOM_STATUS', count: number, statuses: string[] }`
    - `DataScope` lấy từ `~/utils/constants/data-scope`. Không có trường `finance` trong PR 04.
  - `rules.ts`:
    - `computeOccupancy(rooms: ReadonlyArray<{ status: string }>): { occupancy: Occupancy, warnings: PropertyDataWarning[] }`
    - `sumOccupancy(list: ReadonlyArray<Occupancy>): Occupancy`
  - Fixture: `propertyFixture: Record<'vinhTan' | 'thaoDien' | 'binhThanh', { id: string, name: string, rooms: Array<{ id: string, building_id: string, status: RoomStatus }> }>` với số phòng (thuê, trống, bảo trì) lần lượt là 14/1/1, 10/2/0 và 18/1/1 theo brief §5.3. Ngoài ra có `withArchived(rooms, n)` để thêm `n` phòng `archived`.

- [x] **Step 1: Viết test thất bại**:
  - `computeOccupancy(vinhTan.rooms)` cho ra `{ total: 16, occupied: 14, available: 1, maintenance: 1, other: 0, rate: 0.875 }`, `warnings: []`.
  - `withArchived(vinhTan.rooms, 2)` cho cùng kết quả.
  - `[]` cho ra `total: 0, rate: null`.
  - `[{status:'occupied'},{status:'weird'}]` cho ra `total: 2, other: 1, rate: 0.5`, `warnings: [{ code: 'UNKNOWN_ROOM_STATUS', count: 1, statuses: ['weird'] }]`.
  - `sumOccupancy` của ba tòa cho ra `{ total: 48, occupied: 42, available: 4, maintenance: 2, rate: 0.875 }`.
  - `sumOccupancy([{1/1}, {0/3}])` cho ra `rate: 0.25`, không phải 0.5 (cộng tử và mẫu, không lấy trung bình tỷ lệ).
  - `sumOccupancy([])` cho ra `rate: null`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/property/rules.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt hai hàm thuần, không có import runtime nào ngoài kiểu dữ liệu.
- [x] **Step 4:** Chạy lại lệnh ở Step 2. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(property): shared occupancy rule`.

### Task 8: Facade Property và endpoint summary

**Files:**
- Create: `server/domains/property/index.ts`, `server/domains/property/flags.ts`, `server/api/buildings/[id]/summary.get.ts`
- Modify: `server/api/buildings/index.get.ts`, `server/api/buildings/[id].get.ts`, `server/api/rooms/index.get.ts`, `server/api/rooms/[id].get.ts` (gọi facade thay cho service), `nuxt.config.ts` (`runtimeConfig.public.propertySummaryV2`)
- Test: `tests/server/property/summary.test.ts`

**Interfaces:**
- Consumes: `computeOccupancy` từ Task 7; `BuildingService.get`/`list`, `RoomService.list`/`get`; `RoomRepository.listByBuilding(event, buildingId)` (repository này đã loại phòng `archived`); `vietnamDateISO` từ `server/utils/date.ts`.
- Produces, trong `server/domains/property/index.ts`:
  - `listBuildings = BuildingService.list`, `getBuilding = BuildingService.get`, `listRooms = RoomService.list`, `getRoom = RoomService.get`. Đây là các hàm chuyển tiếp, giữ nguyên chữ ký.
  - `getBuildingSummary(event: H3Event, user: AuthUser, input: { buildingIdentifier: string }): Promise<BuildingSummary>`
  - Re-export `computeOccupancy` và `sumOccupancy`.
  - `flags.ts` có `propertySummaryV2Enabled(): boolean`, trả `useRuntimeConfig().public.propertySummaryV2 === true`.
- Hành vi của `getBuildingSummary`:
  - Gọi `BuildingService.get` (đã kiểm `buildings.read` và scope; tòa ngoài scope cho 404).
  - Kiểm thêm `rooms.read`, thiếu thì trả 403 `'Không có quyền xem phòng'`.
  - Lấy phòng qua `RoomRepository.listByBuilding`.
  - `dataScope` là `building.isQa ? 'qa' : 'real'`; `period` là `vietnamDateISO().slice(0, 7)`; `asOf` là `new Date().toISOString()`.
  - `occupancy` bằng `null` khi tòa không có phòng nào, ngược lại là kết quả `computeOccupancy`.
- Endpoint: `GET /api/buildings/[id]/summary` gọi `requireAuth` rồi trả `{ data: await getBuildingSummary(event, user, { buildingIdentifier: id }) }`.

- [x] **Step 1: Viết test thất bại.** Theo mẫu mock của `tests/server/buildings.api.test.ts`: mock `BuildingRepository.findByIdentifier`, `RoomRepository.listByBuilding`, `AssignmentRepository.findBuildingIdsByUser`, và `vi.stubGlobal('useRuntimeConfig', …)`. Các ca:
  - Owner xem Vĩnh Tân: `occupancy.occupied` là 14, `occupancy.total` là 16, `period` khớp `/^\d{4}-\d{2}$/`, `dataScope` là `'real'`.
  - Tòa QA: `dataScope` là `'qa'`.
  - Tòa không có phòng: `occupancy` là `null`.
  - Manager được gán tòa khác: lỗi 404 (Review Focus 4), và `RoomRepository.listByBuilding` không được gọi.
  - Tenant: lỗi 403.
  - Phòng có trạng thái `'weird'`: `dataWarnings[0].code` là `'UNKNOWN_ROOM_STATUS'`.
  - Handler `summary.get.ts` trả envelope `{ data }`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/property/summary.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt facade và endpoint, chuyển bốn handler sang facade, và thêm `propertySummaryV2: process.env.NUXT_PUBLIC_PROPERTY_SUMMARY_V2 === "true"` vào `runtimeConfig.public` kèm comment tên biến như các cờ khác.
- [x] **Step 4:** Chạy `npx vitest run tests/server/property tests/server/buildings.api.test.ts tests/server/rooms.api.test.ts`. Kết quả mong đợi: PASS, test cũ không đổi.
- [x] **Step 5:** Commit với message `feat(property): public facade and building summary endpoint`.

### Task 9: Dashboard dùng quy tắc occupancy qua facade

**Files:**
- Modify: `server/repositories/dashboard/index.ts` (trả thêm dòng phòng thô), `server/services/dashboard/index.ts` (đếm bằng quy tắc khi cờ bật)
- Test: `tests/server/dashboard/occupancy-parity.test.ts`

**Interfaces:**
- Consumes: `computeOccupancy` và `propertySummaryV2Enabled` từ `server/domains/property` (import entry công khai, không import `rules.ts` trực tiếp).
- Produces: kết quả của `DashboardRepository.getSummary` có thêm `rooms: Array<{ building_id: string, status: string }>` lấy từ `snapshot.rooms`, nằm cạnh `summary` và `generatedAt`. Các bộ đếm cũ trong repository giữ nguyên, làm đường quay lui. Nhờ vậy cache 20 giây vẫn giữ một snapshot.
- `DashboardService.getSummary`, khi cờ bật:
  - Thay `summary.rooms` và mọi `buildingBreakdown[i].rooms` bằng `{ total, available, occupied, maintenance }` lấy từ `computeOccupancy`, nhóm theo `building_id`. Kiểu `BuildingRoomStats` giữ nguyên, nên UI không đổi.
  - Có cảnh báo thì gọi `console.warn('[property] UNKNOWN_ROOM_STATUS', { count, statuses })`. Không ghi id hay tên tòa.

- [x] **Step 1: Viết test thất bại.** Mock RPC như `tests/server/dashboard/large-snapshot.test.ts`. Snapshot gồm `vinhTan.rooms` cộng 2 phòng `archived` và `thaoDien.rooms`. Các ca:
  - Cờ bật: Vĩnh Tân trong `buildingBreakdown` có `{ total: 16, occupied: 14, available: 1, maintenance: 1 }`; `summary.rooms.total` là 28.
  - Cờ tắt: Vĩnh Tân có `total: 18` (hành vi cũ, Review Focus 3).
  - Parity: với cùng mảng phòng, `getBuildingSummary` (Task 8, `listByBuilding` mock trả phòng không-archived) và Dashboard khi cờ bật cho cùng `occupied` và `total`.
  - RPC chỉ được gọi 1 lần.
- [x] **Step 2:** Chạy `npx vitest run tests/server/dashboard`. Kết quả mong đợi: test mới FAIL, test cũ PASS.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy `npx vitest run tests/server/dashboard tests/server/property`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(dashboard): count occupancy with the property rule behind propertySummaryV2`.

### Task 10: Building Detail hiển thị occupancy

**Files:**
- Create: `app/composables/buildings/useBuildingSummary.ts`
- Modify: `app/components/buildings/BuildingDetailHero.vue`, `app/pages/dashboard/buildings/[id]/index.vue`
- Test: `tests/components/buildings/BuildingDetailHero.test.ts`, `tests/composables/building-summary.test.ts`

**Interfaces:**
- Consumes: `GET /api/buildings/[id]/summary` từ Task 8; kiểu `BuildingSummary` và `Occupancy`.
- Produces:
  - `useBuildingSummary(id: MaybeRef<string>, enabled: MaybeRef<boolean>): { summary: Ref<BuildingSummary | null>, isLoading: Ref<boolean>, error: Ref<unknown>, refresh: () => Promise<void> }`. Không gọi API khi `enabled` là false.
  - Hero thay prop `occupiedRooms?: number` bằng `occupancy?: Occupancy | null` và `occupancyState?: 'legacy' | 'loading' | 'error' | 'ready'` (mặc định `'legacy'`).

- [x] **Step 1:** Đọc `.agents/skills/zeno-house/references/ui-polish-workflow.md`, dùng `frontend-design` và `hallmark` cho phạm vi hẹp này: chỉ ô "Đang ở", giữ bố cục và token hiện có.
- [x] **Step 2: Viết test thất bại** cho hero (Review Focus 5):
  - `'legacy'`: hiện `0` như cũ.
  - `'loading'`: có `data-test="hero-occupancy-loading"`, không hiện số.
  - `'error'`: hiện "—" và "Không tải được".
  - `'ready'` với `occupancy: null`: hiện "—" và "Chưa có phòng".
  - `'ready'` với Vĩnh Tân: hiện "14/16".

  Test cho composable: `enabled = false` thì không có fetch nào.
- [x] **Step 3:** Chạy `npx vitest run tests/components/buildings/BuildingDetailHero.test.ts tests/composables/building-summary.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 4: Cài đặt.** Page lấy `enabled` từ `useRuntimeConfig().public.propertySummaryV2`, dựng `occupancyState` từ composable, và gọi `refresh` của summary cùng lúc với `refresh` của building.
- [x] **Step 5:** Chạy lại lệnh ở Step 3, rồi chạy `npx vitest run tests/components/buildings tests/composables`. Kết quả mong đợi: PASS.
- [x] **Step 6: Kiểm trên trình duyệt** với cờ bật, trên tòa QA, ở các độ rộng 360, 768 và 1440 px. Kiểm tiếp ô này khi dùng bàn phím và khi bật dark mode. So số trên Building Detail với hàng của tòa đó trên Dashboard. Ghi kết quả vào `verification.md`.
- [x] **Step 7:** Commit với message `feat(buildings): show shared occupancy on building detail`.

### Task 11: Bật ranh giới trong CI và đóng PR 04

**Files:**
- Modify: `.github/workflows/ci.yml` (thêm bước `npm run check:boundaries` ngay sau `lint`), `scripts/check-module-boundaries.mjs` (`allowTbd: false`), `scripts/module-boundaries/baseline.json`, `docs/changes/modular-monolith-ai-foundation/verification.md`, `docs/changes/zeno-house-v2-optimization/implementation-plan.md` (mục W5b-4: R-021 kèm link bằng chứng), `docs/changes/zeno-house-v2-optimization/risk-register.md` (R-021: trạng thái và bằng chứng)

- [x] **Step 1:** Chạy `npm run check:boundaries`. Mục baseline nào đã hết vi phạm sau Task 8 và 9 sẽ bị báo `stale`; xoá đúng các dòng đó.
- [x] **Step 2:** Thay mọi `owner: 'TBD'` trong baseline bằng tên module chịu trách nhiệm, đặt `removeBy` là mã MM (`MM-04B`, `MM-04C`, `MM-04D` hoặc `MM-09`) theo module. Đặt `allowTbd: false`. Chạy lại `npm run check:boundaries`. Kết quả mong đợi: exit 0. PR 04 thêm facade; baseline Property chỉ giảm nhờ chuyển `list-match` sang `server/utils/` (shared). Các cạnh Property còn lại đổi `removeBy` sang mốc của module đích (tenancy/leasing/documents `MM-04B`, utilities/billing/finance `MM-04C`, operations/notifications `MM-04D`, còn lại `MM-09`).
- [x] **Step 3:** Chạy `npm run lint`, `npm run typecheck`, `npm test` và `npm run knowledge:check`. Tất cả phải PASS.
- [x] **Step 4:** Ghi `verification.md`, mục PR 04:
  - BI-01 (phần Dashboard ↔ Detail), BI-03, BI-04 và BI-05 ở phạm vi Property, mỗi mục PASS, FAIL, PENDING hoặc N/A kèm lý do. BI-05 "trên 100 tòa" và "trùng tên" ghi N/A cho PR 04 vì thuộc AI (PR 07).
  - Số cạnh baseline trước và sau.
  - Chênh lệch số Dashboard do loại phòng archived trên tòa QA.
  - V4 và V8: `PENDING`.
- [x] **Step 5:** Cập nhật R-021 trong V2: parity có test và bằng chứng trình duyệt trên tòa QA, chờ bật cờ production. Không tạo task mới trong plan này.
- [x] **Step 6:** Commit, push và mở PR vào `develop` khi chủ dự án giao.

---

## Ngoài phạm vi plan này

PR 02, 03, 05–08 và MM-04B–D, MM-05B, MM-09 lập plan riêng sau khi có `baseline.md` (design §10). `AiBuildingService` dùng `AiBuildingRepository` với DTO riêng cho AI, nên PR 04 giữ nguyên nó; việc chuyển sang facade thuộc PR 07 (MM-05A). Đây là điều chỉnh so với bảng design §7.1.

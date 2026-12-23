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

---

## PR 02 · MM-02 — quyền, thu hồi, QA, file và manifest backup

Nhánh: `feat/mm-02-security-tests` từ `develop`, sau PR 01. Song song được với PR 03. Thiết kế:
[design §13.2](./design.md#132-pr-02--mm-02-quyền-thu-hồi-qa-file-và-manifest-backup).

### Global Constraints (bổ sung cho PR 02)

- Migration R-019 chỉ là file trong `supabase/migrations/`; không áp, không `db push`, không đổi grant hay cấu
  hình Auth trên cloud, không sinh lại `database.types.ts`. Không code nào phụ thuộc migration này.
- Không chạy fixture SQL, mutation thử hay workflow backup/drill trên DB dùng chung. Workflow chỉ được kiểm tĩnh;
  chạy thật là việc của chủ dự án sau merge.
- Log backup/drill chỉ in tên khóa và PASS/FAIL/CHANGED, không bao giờ in số dòng, số tiền, digest hay tên file.
- Test "đỏ trước sửa": ghi kết quả FAIL của Step chạy đầu vào commit message hoặc `verification.md`. Test chỉ mô
  tả hành vi hiện có (characterization) phải ghi rõ là PASS ngay; nếu FAIL thì đó là lỗi, sửa trong cùng task và
  ghi lại.
- Mọi file server mới nằm trong `server/utils/**` (module `shared`); `npm run check:boundaries` không được thêm
  mục baseline.
- Stub `useRuntimeConfig` trong test ngoài production phải có `nonprodDbRef` và `public.supabase.url` khớp nhau
  sau Task 14.

### Review Focus

1. **Manifest:** dump thiếu `auth.users`, chép 9/10 file, cùng số dòng khác nội dung, dữ liệu đổi trong lúc backup đều bị phát hiện; archive v1 vẫn so được. Test ở Task 12, 13.
2. **DB không rõ:** máy ngoài production có `NUXT_NONPROD_DB_REF` thiếu hoặc sai thì mọi ghi thử bị từ chối trước khi tra QA; production không đổi. Test ở Task 14.
3. **Đổi người dùng trên cùng thiết bị:** không còn nháp, dữ liệu Nuxt nội bộ hay mã hội thoại AI của người trước. Test ở Task 16.
4. **Manager vừa bị đổi tòa và URL file:** request kế tiếp dùng phạm vi mới, không ký URL khi bị từ chối. Test ở Task 17, 18.
5. **Migration R-019:** không thu hồi gì của `service_role`, không đụng `storage`, có fixture âm tính và truy vấn chụp grant để quay lui. Test ở Task 20.

### Task 12: Backup — đủ bucket, phát hiện thiếu bảng và chép thiếu (MM-G16, phần 1)

**Files:**
- Create: `scripts/backup/buckets.mjs`, `scripts/backup/objects.sql`
- Modify: `scripts/backup/finalize-manifest.mjs`, `scripts/backup/compare-manifest.mjs`, `scripts/backup/manifest.sql`, `.github/workflows/backup.yml`, `docs/development/backup.md`
- Test: `tests/scripts/backup-finalize-manifest.test.ts`, `tests/scripts/backup-manifest.test.ts`, `tests/scripts/backup-workflows.test.ts`

**Interfaces:**
- `buckets.mjs`: `export const BACKUP_BUCKETS = ['building-invoice-assets', 'contract-documents', 'expense-receipts', 'tenant-documents', 'tenant-id-images', 'user-avatars']`.
- `finalize-manifest.mjs`:
  - `export const DUMP_EXCLUDED_TABLES = ['auth.schema_migrations']`
  - `countStorage(dir): { files: Record<string, number>, bytes: Record<string, number> }`; `countFiles` giữ nguyên, gọi `countStorage(dir).files`.
  - `buildExpected({ prod, objectsAfterCopy, copyCounts, storage }): { manifest, missingTables: string[], shortBuckets: string[] }`, trong đó `prod` là `manifest.json` đọc sau dump, `objectsAfterCopy` là `{ objects, objectBytes }`.
  - `manifest = { version: 2, tables, counts: copyCounts, sums: prod.sums, storage: storage.files, storageBytes: storage.bytes }`, `tables` là khóa `prod.counts` đã sắp xếp.
  - CLI `expected <work>` đọc `manifest.json`, `objects-after-copy.json`, `db/data.sql`, `storage/`. Exit 1 nếu có `missingTables` hoặc `shortBuckets`; stderr chỉ có `table missing from dump: <key>` và `bucket copied short: <bucket>`. CLI `actual` ghi thêm `storageBytes`.
- `compare-manifest.mjs`: thêm mục `storageBytes`; bảng chỉ có sau restore chỉ được PASS khi rỗng **và** không nằm trong `expected.tables`. Manifest không có `version` so theo luật cũ.
- `manifest.sql`: `objects` lấy theo `BACKUP_BUCKETS`; thêm `'objectBytes'` là `sum(coalesce((metadata->>'size')::bigint, 0))` theo bucket. `objects.sql` chỉ đọc, in `{ objects, objectBytes }` cho cùng danh sách.
- `backup.yml`: vòng chép dùng sáu bucket; sau bước chép thêm bước `Count production objects after the copy` chạy `psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f scripts/backup/objects.sql > "$WORK/objects-after-copy.json" "$SUPABASE_DB_URL"`; bước nén xóa thêm file này.

- [x] **Step 1: Viết test thất bại.**
  - `backup-workflows.test.ts` › `backs up every bucket the migrations create`: lấy id từ mọi `insert into storage.buckets (...) values ('<id>'` trong `supabase/migrations/*.sql`; mỗi id phải có trong `BACKUP_BUCKETS`, `backup.yml`, `manifest.sql`, `objects.sql`. Mong đợi FAIL ở `expense-receipts`.
  - `backup-workflows.test.ts` › `counts production objects again after the copy`: `backup.yml` có lệnh `objects.sql` ở trên và lệnh này đứng sau `rclone copy`, trước `finalize-manifest.mjs expected`.
  - `backup-finalize-manifest.test.ts`:
    - `reports auth.users missing from the dump`: `prod.counts` có `'auth.users': 3`, `copyCounts` không có. `missingTables` là `['auth.users']`.
    - `ignores tables the dump never contains`: `'auth.schema_migrations'` chỉ có ở `prod`. `missingTables` là `[]`.
    - `flags 9 of 10 files copied`: `prod.objects.docs = 10`, `objectsAfterCopy.objects.docs = 10`, `storage.files.docs = 9`. `shortBuckets` là `['docs']`.
    - `tolerates an upload during the copy` (10, 11, chép 10) và `tolerates a delete during the copy` (10, 9, chép 9): `shortBuckets` là `[]`.
    - `flags the same file count with missing bytes`: 10 file đủ, byte 900 so với 1000 và 1000. `shortBuckets` là `['docs']`.
    - `countStorage sums file sizes per bucket`.
    - Ba test `buildExpected` hiện có viết lại theo chữ ký mới; ca "bucket rỗng" giờ nằm trong `shortBuckets`.
  - `backup-manifest.test.ts`:
    - `fails a production table that the restore only has empty`: `expected = { version: 2, tables: ['auth.users', 'public.a'], counts: { 'public.a': 1 }, ... }`, `actual.counts = { 'public.a': 1, 'auth.users': 0 }`. Kết quả có `{ key: 'counts.auth.users', ok: false }`.
    - `still accepts a new empty platform table that production never had` (khóa không có trong `tables`).
    - `compares storage bytes per bucket`.
    - `keeps the v1 rule for archives without a version`.
    - `manifest.sql` › `lists exactly BACKUP_BUCKETS and sums object bytes`; `objects.sql` › `is read-only` (cùng regex với `manifest.sql`).
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/backup-finalize-manifest.test.ts tests/scripts/backup-manifest.test.ts tests/scripts/backup-workflows.test.ts`. Kết quả mong đợi: các test mới FAIL, test cũ PASS.
- [x] **Step 3:** Cài đặt theo Interfaces. Sửa `docs/development/backup.md`: "năm bucket" thành "sáu bucket", liệt kê `expense-receipts`, mô tả hai lỗi mới của job và cách xử lý (xem bảng bị thiếu hoặc bucket chép thiếu, chạy lại job).
- [x] **Step 4:** Chạy lại lệnh ở Step 2. Kết quả mong đợi: PASS, `assertHardened` vẫn đạt cho cả hai workflow.
- [x] **Step 5:** Commit với message `fix(backup): cover expense-receipts and detect missing tables and short copies`.

### Task 13: Backup — so nội dung và dữ liệu đổi trong lúc backup (MM-G16, phần 2)

**Files:**
- Modify: `scripts/backup/manifest.sql`, `scripts/backup/finalize-manifest.mjs`, `scripts/backup/compare-manifest.mjs`, `.github/workflows/backup.yml`, `docs/development/backup.md`, `docs/changes/offsite-backup/verification.md` (ghi thay đổi, chưa có lần chạy)
- Test: cùng ba file test của Task 12

**Interfaces:**
- `manifest.sql`: ngay sau `begin transaction read only;` thêm `set local timezone = 'UTC';`. Thêm `'digests'`: với mỗi bảng `public.invoices`, `public.invoice_payments`, `public.contract_payments`, `public.contracts`, `public.tenants`, giá trị là `md5(coalesce(string_agg(md5(t::text), '' order by t.id), ''))`; với `auth.users` dùng `md5(row(u.id, u.email, u.raw_app_meta_data)::text)`. Khóa dạng `public.invoices`.
- `backup.yml`: bước `Read production manifest before the dump` chạy `manifest.sql` vào `"$WORK/manifest.before.json"` (cùng cờ psql), đặt trước `Dump database`. Bước nén xóa file này.
- `buildExpected({ before, prod, objectsAfterCopy, copyCounts, storage })` thêm:
  - `manifest.digests = prod.digests`
  - `manifest.changed`: các khóa `sums.<k>` và `digests.<k>` có giá trị khác nhau giữa `before` và `prod`, đã sắp xếp.
  - CLI in `changed during backup: <key>` ra stderr cho từng khóa, không làm exit khác 0.
- `compareManifest` thêm mục `digests`. Khóa nằm trong `expected.changed` cho `{ key, ok: false, verdict: 'CHANGED' }`; các khóa khác có `verdict` là `'PASS'` hoặc `'FAIL'`. CLI in `<key> <verdict>`.

- [x] **Step 1: Viết test thất bại.**
  - `backup-manifest.test.ts` › `detects the same row count with different content`: `counts` bằng nhau, `digests['public.invoices']` khác nhau. Mong đợi `{ key: 'digests.public.invoices', ok: false, verdict: 'FAIL' }`.
  - `backup-manifest.test.ts` › `reports a key that changed during the backup as CHANGED`: `expected.changed = ['sums.invoices.paid_amount']`; CLI exit 1, stdout có dòng `sums.invoices.paid_amount CHANGED` và không có chuỗi số nào của dữ liệu.
  - `backup-finalize-manifest.test.ts` › `lists sums and digests that differ before and after the dump`: `before.sums['invoices.paid_amount'] = '10.00'`, `prod` là `'12.00'`; `before.digests` bằng `prod`. `manifest.changed` là `['sums.invoices.paid_amount']`.
  - `backup-manifest.test.ts` › `manifest.sql` › `pins UTC and digests the money and identity tables`: có `set local timezone = 'utc'`, có đủ sáu tên bảng, `auth.users` chỉ lấy `id`, `email`, `raw_app_meta_data`, không có `encrypted_password`.
  - `backup-workflows.test.ts` › `reads the manifest before and after the dump`: thứ tự `manifest.before.json` → `supabase db dump` → `manifest.json`.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/backup-finalize-manifest.test.ts tests/scripts/backup-manifest.test.ts tests/scripts/backup-workflows.test.ts`. Kết quả mong đợi: các test mới FAIL.
- [x] **Step 3:** Cài đặt. Trong `docs/development/backup.md`, thêm mục "Drill báo CHANGED": dump vẫn nhất quán; chạy drill trên archive của đêm khác; nếu hai đêm liền đều có `CHANGED` cùng khóa thì điều tra.
- [x] **Step 4:** Chạy lại lệnh ở Step 2, rồi chạy `npx vitest run tests/scripts`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Ghi vào `docs/changes/offsite-backup/verification.md` một dòng "manifest v2, chưa chạy thật: PENDING `workflow_dispatch` backup rồi drill sau merge".
- [x] **Step 6:** Commit với message `feat(backup): content digests and changed-during-backup detection in the manifest`.

### Task 14: Từ chối ghi thử khi không rõ DB đích (MM-G04)

**Files:**
- Create: `server/utils/runtime-identity.ts`
- Modify: `server/utils/tenant-facing-write-guard.ts`, `nuxt.config.ts` (`runtimeConfig.nonprodDbRef`), `docs/development/local-setup.md`, `docs/changes/e2e-qa-harness/index.md` (biến cần đặt trước khi chạy E2E)
- Test: `tests/server/utils/runtime-identity.test.ts`, `tests/server/utils/tenant-facing-write-guard.test.ts`; cập nhật stub ở các test đang giả lập ngoài production (tìm bằng `grep -rln "deploymentEnv" tests/server`)

**Interfaces:**
- `supabaseProjectRef(url: unknown): string | null`: khớp `^https://([a-z0-9]{20})\.supabase\.co/?$` (không phân biệt hoa thường) thì trả ref chữ thường, ngược lại `null`.
- `isNonprodDbAcknowledged(config): boolean`: `true` khi ref từ `config.public.supabase.url` khác `null` và bằng `String(config.nonprodDbRef ?? '').trim().toLowerCase()`.
- `warnIfProductionOutsideVercel(config, env = process.env): void`: khi `config.deploymentEnv === 'production'` và `env.VERCEL !== '1'` thì `console.warn('[runtime-identity] production outside Vercel')`, mỗi tiến trình một lần. Gọi trong nhánh production của `isBuildingWriteAllowed`.
- `nuxt.config.ts`: `nonprodDbRef: process.env.NUXT_NONPROD_DB_REF || ""` kèm comment tên biến như các khóa bên cạnh.
- `isBuildingWriteAllowed`: sau kiểm tra production, nếu `!isNonprodDbAcknowledged(config)` thì `console.warn('[NONPROD_DB_UNKNOWN]')` và trả `false`, không gọi `BuildingQaRepository.isQaBuilding`. Lỗi vẫn dùng code `NONPROD_WRITE_BLOCKED`; message riêng: `'Chưa xác nhận DB đích của môi trường thử (NUXT_NONPROD_DB_REF), nên thao tác ghi bị chặn.'`.

- [x] **Step 1: Viết test thất bại.**
  - `runtime-identity.test.ts`: ref hợp lệ; URL tên miền riêng, `http://`, chuỗi rỗng và `undefined` cho `null`; `isNonprodDbAcknowledged` đúng/sai theo từng cặp; cảnh báo production chỉ in một lần và không in khi `VERCEL=1`.
  - `tenant-facing-write-guard.test.ts`:
    - `refuses a QA building write outside production when the DB ref is not set`: `isQaBuilding` mock trả `true`, `nonprodDbRef: ''`. Mong đợi `isTenantFacingWriteAllowed` là `false` và `isQaBuilding` không được gọi.
    - `refuses when the acknowledged ref differs from the configured Supabase URL`.
    - `refuses an allowlisted building when the DB is unknown` (allowlist không vượt qua kiểm tra DB).
    - `allows a QA building when the ref matches`.
    - `ignores nonprodDbRef in production`.
    - `assertTenantFacingWriteAllowed` với DB không rõ: 403, code `NONPROD_WRITE_BLOCKED`, message chứa `NUXT_NONPROD_DB_REF`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/utils/runtime-identity.test.ts tests/server/utils/tenant-facing-write-guard.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt. Cập nhật stub ngoài production trong các test hiện có: thêm `nonprodDbRef` và `public: { supabase: { url } }` khớp nhau, để hành vi cũ của chúng giữ nguyên. Trong `local-setup.md`, mục "Production Database Write Guard", thêm `NUXT_NONPROD_DB_REF` (mã project, lấy từ URL Supabase) là điều kiện bắt buộc cho mọi ghi ngoài production.
- [x] **Step 4:** Chạy `npx vitest run tests/server`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(write-guard): refuse nonproduction writes when the target database is not acknowledged`.

### Task 15: Registry chính sách ghi ngoài production (MM-G04)

**Files:**
- Create: `server/utils/nonprod-write-policy.ts`
- Test: `tests/server/security/nonprod-write-policy.test.ts`

**Interfaces:**
- `NonprodWritePolicyKind = 'qa-guard' | 'blocked-outside-production' | 'own-account' | 'worker-secret' | 'residual-real-write'`
- `NonprodWritePolicy = { routePrefix: string, kind: NonprodWritePolicyKind, guardFiles?: string[], reason: string, removeBy?: string }`
- `NONPROD_WRITE_POLICIES: readonly NonprodWritePolicy[]`. Route khớp theo tiền tố dài nhất, tính từ `server/api/`, giống `server/utils/audit-mutation-registry.ts`.
- Ý nghĩa:
  - `qa-guard`: service trong `guardFiles` gọi guard tòa QA.
  - `blocked-outside-production`: tạo tòa mới (`assertPhase01BuildingCreationAllowed`) hoặc dispatcher bị chặn.
  - `own-account`: chỉ đổi dữ liệu của chính actor, như `auth/`, `users/me/`, `tenant/`.
  - `worker-secret`: `internal/**`, `webhooks/**` dùng `internalSecretMatches` hoặc chữ ký webhook.
  - `residual-real-write`: rủi ro còn lại đã chấp nhận, như thanh toán, void, sửa hợp đồng; bắt buộc `reason` và `removeBy`.

- [x] **Step 1: Viết test thất bại** (file registry chưa tồn tại):
  - `classifies every mutating API route`: mọi file `*.post|put|patch|delete.ts` dưới `server/api` khớp đúng một chính sách theo tiền tố dài nhất. Danh sách chưa phân loại phải là `[]`.
  - `qa-guard entries point at a service that calls the guard`: mỗi file trong `guardFiles` tồn tại và chứa `assertPhase01WriteAllowed(`, `assertTenantFacingWriteAllowed(` hoặc `isTenantFacingWriteAllowed(`.
  - `worker-secret routes check the secret`: mỗi route khớp chứa `internalSecretMatches` hoặc gọi hàm xác thực chữ ký đã khai báo trong `reason`.
  - `residual entries carry a reason and a removal milestone`: `removeBy` khớp `/^(MM-\d|DEC-08)/`.
  - `residual routes never grow`: số route khớp `residual-real-write` ≤ `RESIDUAL_ROUTE_BASELINE`. Hằng số này khai báo trong test, bằng số đếm lúc viết registry.
- [x] **Step 2:** Chạy `npx vitest run tests/server/security/nonprod-write-policy.test.ts`. Kết quả mong đợi: FAIL (thiếu module).
- [x] **Step 3:** Viết registry. Phân loại dựa trên mã nguồn thật, đọc service đứng sau từng nhóm route. Không đoán: route nào chưa rõ thì ghi `residual-real-write` với lý do "chưa xác minh".
- [x] **Step 4:** Chạy lại lệnh ở Step 2 và `npm run check:boundaries`. Kết quả mong đợi: PASS. Ghi `RESIDUAL_ROUTE_BASELINE` và danh sách tiền tố residual vào `verification.md` (Task 21).
- [x] **Step 5:** Commit với message `test(write-guard): classify every mutating route for nonproduction writes`.

### Task 16: Xóa dữ liệu riêng phía client khi logout và đổi người dùng (MM-G11)

**Files:**
- Create: `app/utils/auth/private-client-state.ts`
- Modify: `app/composables/auth/useAuth.ts`, `app/plugins/portal-session.client.ts`, `app/composables/useAiChat.ts` (dùng hằng số khóa chung)
- Test: `tests/composables/private-client-state.test.ts`, `tests/composables/portal-session-plugin.test.ts`, `tests/composables/auth-logout.test.ts` (tạo mới nếu chưa có test logout)

**Interfaces:**
- `PRIVATE_LOCAL_STORAGE_PREFIXES = ['building-form:', 'contract-form:', 'room-form:', 'tenant-form:'] as const`
- `AI_CONVERSATION_STORAGE_KEY = 'zeno-ai-conversation-id'`; `PRIVATE_SESSION_STORAGE_KEYS = [AI_CONVERSATION_STORAGE_KEY]`
- `SESSION_OWNER_KEY = 'zeno.session-owner'`
- `clearPrivateClientState(stores?: { local?: Storage, session?: Storage }): void`: xóa khóa local theo tiền tố, các khóa session ở trên và `SESSION_OWNER_KEY`; lỗi storage bị bỏ qua.
- `claimSessionOwner(identity: string, stores?): boolean`: chủ cũ đã lưu khác `identity` thì gọi `clearPrivateClientState`, lưu `identity` và trả `true`; còn lại lưu `identity` và trả `false`.
- `logout()`: sau `signOut` thành công, gọi `clearPrivateClientState()` rồi `clearNuxtData()` không tham số.
- Plugin: giữ việc xóa dữ liệu portal khi danh tính đổi. Thêm: khi danh tính mới khác `null` và `claimSessionOwner` trả `true` thì gọi `clearNuxtData()`. Danh tính về `null` (hết hạn) không xóa nháp.

- [x] **Step 1: Viết test thất bại.**
  - `auth-logout.test.ts` › `clears internal async data, not only portal keys`: `clearNuxtData` được gọi không có predicate. Hiện đang FAIL (`isPortalDataKey`).
  - `auth-logout.test.ts` › `removes form drafts and the AI conversation id but keeps device preferences`: trước logout có `tenant-form:create`, `contract-form:edit:x`, `zeno-ai-conversation-id`, `zeno.sidebar-collapsed`, `dashboard-theme-preference`, `zeno-portal-device`. Sau logout chỉ còn ba khóa cuối.
  - `portal-session-plugin.test.ts` › `clears the previous user's drafts and data when another user signs in on the device`: chủ đã lưu là A, danh tính chuyển `null → B`. Nháp bị xóa, `clearNuxtData()` được gọi.
  - `portal-session-plugin.test.ts` › `keeps drafts when the same user signs in again after expiry` (A → null → A).
  - `private-client-state.test.ts` › `classifies every browser storage key`: quét `app/**/*.{ts,vue}` tìm `localStorage`, `sessionStorage`, `useStorage(`. Mỗi file phải có trong bảng phân loại của test (`private`, `device-preference` hoặc `flow-state`, kèm lý do). File mới chưa phân loại làm test fail. Mọi file `private` phải dùng khóa có tiền tố trong `PRIVATE_LOCAL_STORAGE_PREFIXES` hoặc có trong `PRIVATE_SESSION_STORAGE_KEYS`.
- [x] **Step 2:** Chạy `npx vitest run tests/composables/private-client-state.test.ts tests/composables/portal-session-plugin.test.ts tests/composables/auth-logout.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt. Không đổi giao diện hay chuỗi hiển thị.
- [x] **Step 4:** Chạy `npx vitest run tests/composables tests/pages`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `fix(auth): clear private client state on logout and on a user switch`.

### Task 17: Ma trận actor R-019 ở tầng service (MM-G03)

**Files:**
- Create: `tests/__fixtures__/security/actors.ts`, `tests/server/security/actor-matrix.test.ts`

**Interfaces:**
- Fixture:
  - Tòa `B1`, `B2` (thật), `BQ` (QA) với UUID cố định.
  - Actor: `admin`, `ownerB1`, `managerB1`, `managerB1B2`, `managerNone`, `managerMoved`. Mỗi actor là `AuthUser` với `app_metadata.role`.
  - Kho gán tòa thay đổi được: `assignments.set(userId, ids)`. Mock `AssignmentRepository.findBuildingIdsByUser` đọc từ kho này.
  - `newEvent()` tạo `event.context` mới cho mỗi request.
- Bề mặt kiểm: `BuildingService.get` và `list`, `RoomService.get`, `getBuildingSummary` (facade Property), `DashboardService.getSummary`, `OperationsReportService.getReport`. Mock repository theo mẫu của `tests/server/property/summary.test.ts` và `tests/server/dashboard/cache.test.ts`.

- [x] **Step 1: Viết test** (characterization, mong đợi PASS ngay; FAIL nghĩa là lỗi phạm vi):
  - `managerB1`: `get(B1)` trả dữ liệu; `get(B2)` cho 404; `list` chỉ truyền `[B1]` xuống repository; `getBuildingSummary(B2)` cho 404 và `RoomRepository.listByBuilding` không được gọi.
  - `managerB1B2`: B1 và B2 đều đọc được.
  - `managerNone`: phạm vi là `[]`, không phải `null`; Dashboard truyền `[]` xuống repository; `get(B1)` cho 404.
  - `managerMoved`: request 1 đọc được B1. Sau `assignments.set(id, [B2])`, request 2 trên cùng instance cho 404 ở B1 và đọc được B2.
  - `ownerB1`: Dashboard với `data_scope: 'qa'` cho 403 `'Chỉ quản trị viên được xem dữ liệu QA.'`.
  - `admin`: Dashboard mặc định `real` không có `BQ` trong phạm vi.
  - `OperationsReportService.getReport` cho B2 với `managerB1`: 404, `fetchSnapshot` không được gọi, cache không được đọc.
- [x] **Step 2:** Chạy `npx vitest run tests/server/security/actor-matrix.test.ts`. Kết quả mong đợi: PASS. Nếu FAIL: tái hiện riêng, sửa service trong commit `fix(scope): …`, rồi ghi vào `verification.md`.
- [x] **Step 3:** Commit với message `test(security): R-019 actor matrix across property, dashboard and reports`.

Phiên cũ sau thu hồi đã có test ở `tests/server/namespace-middleware.test.ts` (tài khoản bị xóa, bị khóa hoặc đổi role cho 404). Giới hạn trễ giữa instance thuộc Task 19. AI thuộc PR 07.

### Task 18: Ma trận quyền tải file và trần thời hạn signed URL (MM-G18)

**Files:**
- Create: `server/utils/signed-url-policy.ts`, `tests/server/security/file-access-matrix.test.ts`, `tests/server/security/signed-url-policy.test.ts`
- Modify (chỉ thay hằng số thời hạn): `server/repositories/contract-documents.ts`, `server/repositories/user-avatars.ts`, `server/repositories/building-invoice-profiles.ts`, `server/repositories/tenant-portal/documents.ts`, `server/repositories/tenant-portal/identity-images.ts`, `server/services/tenants/index.ts`, `server/services/operations-report/expenses.ts`

**Interfaces:**
- `SIGNED_URL_TTL = { contractDocument: 60, invoiceAsset: 600, avatar: 300, tenantDocument: 300, identityImage: 300, expenseReceipt: 300 } as const`
- `SIGNED_URL_MAX_TTL_SECONDS = 600`, `IDENTITY_SIGNED_URL_MAX_TTL_SECONDS = 300`
- Giá trị giữ nguyên giá trị đang chạy. `TENANT_DOCUMENT_SIGNED_URL_TTL_SECONDS` vẫn được export, gán bằng `SIGNED_URL_TTL.tenantDocument`.

- [x] **Step 1: Viết test thất bại.**
  - `signed-url-policy.test.ts` › `every createSignedUrl call uses the shared TTL policy`: quét `server/**/*.ts`; đối số thứ hai của mọi `createSignedUrl(` phải bắt đầu bằng `SIGNED_URL_TTL.`. Hiện FAIL ở bảy file.
  - `signed-url-policy.test.ts` › `TTLs stay within the ceilings`: mọi giá trị ≤ 600, `identityImage` ≤ 300.
  - `file-access-matrix.test.ts` (dùng fixture Task 17):
    - `ContractDocumentService.download`: `managerB1` với tài liệu của B2 cho 404 và `ContractDocumentRepository.signedUrl` không được gọi; với B1 thì trả `{ url, expiresIn: 60 }`; tenant cho 403.
    - Đọc tenant có ảnh giấy tờ chỉ gắn hợp đồng ở B2 bằng `managerB1`: 404, không ký URL (mock `db().storage`).
    - `BuildingExpenseService.list` cho B2 bằng `managerB1`: bị từ chối và không ký URL hóa đơn chi phí.
    - Đọc invoice profile của B2 bằng `managerB1`: 404 và không ký asset.
    - Portal: tenant A xin tài liệu của tenant B cho 404. Nếu `tests/server/tenant-portal/documents-service.test.ts` đã có ca này thì chỉ dẫn link, không viết lại.
- [x] **Step 2:** Chạy `npx vitest run tests/server/security/signed-url-policy.test.ts tests/server/security/file-access-matrix.test.ts`. Kết quả mong đợi: test chính sách FAIL; ma trận là characterization, mong đợi PASS (FAIL nghĩa là lỗi, sửa và ghi lại như Task 17).
- [x] **Step 3:** Thay hằng số thời hạn trong bảy file. Không đổi luồng hay lớp gọi.
- [x] **Step 4:** Chạy `npx vitest run tests/server`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `test(security): file access matrix and one signed URL TTL policy`.

### Task 19: Cache hai instance: ghi ở A, đọc ở B, thu hồi (MM-G24)

**Files:**
- Create: `tests/server/security/multi-instance-cache.test.ts`

**Interfaces:**
- `loadInstance()`: gọi `vi.resetModules()` rồi import động `DashboardService`, `OperationsReportService`, middleware `02.namespace`, `server/utils/reporting-data-version`. Mỗi lần gọi là một instance với cache riêng.
- Mock repository khai báo bằng `vi.hoisted`, dùng chung cho mọi instance như một DB chung.
- Fake timers cho TTL.

- [x] **Step 1: Viết test** (characterization; tên test ghi giới hạn trễ):
  - `dashboard on B serves the pre-write total for at most 20 s after a write on A`: A và B đã có cache; ghi ở A (`bumpReportingDataVersion` của A); A đọc số mới ngay; B đọc số cũ ở 19 999 ms và số mới ở 20 001 ms.
  - `assignment revoke takes effect on B at the next request`: `managerB1` có cache trên B; đổi gán thành `[]`; request kế tiếp trên B truyền `[]` xuống repository, không trả tổng cũ.
  - `a deleted account keeps passing on a warm instance for at most 15 s`: B đã xác thực ở t0; xóa tài khoản; B cho qua ở 14 999 ms, trả 404 ở 15 001 ms; A (lạnh) trả 404 ngay.
  - `a closed operations report on B stays stale for up to CLOSED_REPORT_TTL_MS after a payment on A`: B trả bản cũ ở 299 999 ms và bản mới sau 300 001 ms.
- [x] **Step 2:** Chạy `npx vitest run tests/server/security/multi-instance-cache.test.ts`. Kết quả mong đợi: PASS và mô tả đúng hành vi hiện tại. Nếu thu hồi gán tòa không có hiệu lực ngay thì đó là lỗi P0: sửa trong task này.
- [x] **Step 3:** Ghi bảng giới hạn trễ vào `verification.md` (Task 21): Dashboard 20 giây, báo cáo mở 15 giây, báo cáo đã chốt 300 giây, danh mục 300 giây, tài khoản 15 giây, gán tòa 0 giây. Ghi đề xuất cho PR 05.
- [x] **Step 4:** Commit với message `test(cache): characterize cross-instance staleness and revocation bounds`.

### Task 20: File migration R-019 thu hồi grant client, chưa áp (MM-G03, V2 W5b-4)

**Files:**
- Create:
  - `tests/server/security/client-data-access.test.ts`
  - `supabase/migrations/20261220150000_r019_revoke_client_grants.sql`
  - `supabase/tests/r019-client-grants.sql`
  - `supabase/verification/r019_client_grants_snapshot.sql`
  - `tests/server/security/r019-grants-migration.test.ts`
- Modify:
  - `docs/changes/zeno-house-v2-optimization/wave-5-rollback.md`: mục R-019, quay lui bằng snapshot grant.
  - `docs/changes/zeno-house-v2-optimization/implementation-plan.md`: ghi chú vào W5b-4.

**Interfaces:**
- Migration, một transaction:
  - `begin; set local lock_timeout = '5s';`
  - `revoke all on all tables in schema public from anon, authenticated;`
  - `revoke all on all sequences in schema public from anon, authenticated;`
  - `revoke execute on all functions in schema public from public, anon, authenticated;`
  - `grant execute on all functions in schema public to service_role;`
  - `alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;` và tương tự cho sequences và functions (functions thu hồi cả khỏi `public`).
  - `commit;`
  - Comment đầu file: lý do, điều kiện tiên quyết, "không áp trước khi W5b-4 được duyệt", cách quay lui.
- `r019_client_grants_snapshot.sql`: chỉ đọc (`begin transaction read only` … `rollback`). Liệt kê `grantee, privilege_type, object` cho `anon`, `authenticated`, `public` trên bảng, sequence và hàm thuộc `public`, kèm default ACL. Kết quả lưu riêng, không commit.
- Fixture `r019-client-grants.sql`: chạy trong một transaction sau thân migration, kết thúc bằng `rollback`.
  - CHECK 1: `authenticated` và `anon` không có `select`, `insert`, `update`, `delete` trên mọi bảng `public`.
  - CHECK 2: với JWT manager (`set local role authenticated`), `select` trên `public.buildings` lỗi `42501`.
  - CHECK 3: `authenticated` không có `execute` trên mọi hàm `public` (kể cả qua `PUBLIC`).
  - CHECK 4: `service_role` vẫn `select` được `public.buildings` và `execute` được một RPC đang dùng.
  - Đối chứng âm: chạy không có thân migration thì CHECK 2 phải fail.

- [x] **Step 1: Viết test thất bại.**
  - `client-data-access.test.ts` › `browser code only uses Supabase auth`: trong `app/**`, mọi lời gọi qua `useSupabaseClient()` chỉ dùng `.auth`; không có `.from(`, `.rpc(`, `.storage`, `.channel(` hay `.functions` trên client Supabase. PASS ngay (điều kiện tiên quyết).
  - `client-data-access.test.ts` › `server code never uses the user-token Supabase client`: `server/**` không import `serverSupabaseClient` từ `#supabase/server`. PASS ngay.
  - `r019-grants-migration.test.ts` (FAIL vì file chưa có), kiểm như `tests/server/audit/audit-policy-migration.test.ts`:
    - Một transaction có `lock_timeout`.
    - Có đủ các lệnh revoke ở trên, kể cả default privileges.
    - Không có `revoke … from service_role`, không có `storage.` hay `auth.`, không có `drop`, `delete`, `update`, `insert`.
    - Snapshot là chỉ đọc.
    - Fixture kết thúc bằng `rollback;` và có CHECK 1–4.
- [x] **Step 2:** Chạy `npx vitest run tests/server/security/client-data-access.test.ts tests/server/security/r019-grants-migration.test.ts`. Kết quả mong đợi: test migration FAIL, test điều kiện PASS.
- [x] **Step 3:** Viết ba file SQL. Không chạy chúng ở đâu cả.
- [x] **Step 4:** Chạy lại lệnh ở Step 2. Kết quả mong đợi: PASS.
- [x] **Step 5:** Cập nhật V2 W5b-4: "R-019: file migration `20261220150000`, fixture và snapshot đã có trên `feat/mm-02-security-tests`, chưa áp. Để áp cần: chủ dự án duyệt, chạy snapshot, chạy fixture trong transaction rollback trên DB phù hợp, rồi áp. Thời hạn token và thu hồi phiên khi xóa người dùng còn mở." Thêm mục R-019 vào `wave-5-rollback.md`.
- [x] **Step 6:** Commit với message `feat(security): R-019 client grant revocation migration (not applied) with fixture and snapshot`.

### Task 21: Đóng PR 02

**Files:**
- Modify:
  - `docs/changes/modular-monolith-ai-foundation/verification.md` (mục PR 02)
  - `docs/changes/modular-monolith-ai-foundation/baseline.md` (trạng thái MM-G03, G04, G11, G16, G18, G24 trong bảng ánh xạ)
  - `docs/changes/zeno-house-v2-optimization/implementation-plan.md` (P07-2, P10-3, S7: một câu liên kết bằng chứng mới; W5b-4 đã làm ở Task 20)
  - `docs/changes/zeno-house-v2-optimization/risk-register.md` (R-019: thêm trạng thái file migration, chưa đóng)

- [x] **Step 1:** Chạy `npm run check:boundaries`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run knowledge:check`. Tất cả phải PASS; `check:boundaries` không thêm mục baseline.
- [x] **Step 2:** Ghi `verification.md`, mục PR 02:
  - SHA và các lệnh đã chạy.
  - Với mỗi gap MM-G03, G04, G11, G16, G18, G24: PASS, FAIL, BLOCKED, PENDING hoặc N/A kèm lý do; test nào đỏ trước sửa và lỗi nào được sửa.
  - Bảng giới hạn trễ của Task 19 và số route `residual-real-write` của Task 15.
  - Mức bằng chứng: V1 đến V3 và V6 lấy từ test; V4 PENDING (catalog, migration chưa áp); V5 và V7 PENDING (trình duyệt và thiết bị thật, P07-2); V8 PENDING.
- [x] **Step 3:** Ghi checklist cho chủ dự án, mỗi mục một lệnh hoặc thao tác cụ thể:
  - Sau merge, chạy `workflow_dispatch` backup rồi drill. Mong đợi: drill PASS hoặc CHANGED, không có `table missing` hay `bucket copied short`.
  - Đặt `NUXT_NONPROD_DB_REF` trên máy dev và máy chạy E2E.
  - Xác nhận `VERCEL=1` ở runtime production qua log `[runtime-identity]`: không có cảnh báo nghĩa là đạt.
  - Duyệt và áp migration R-019 theo W5b-4.
  - Rút thời hạn access token (Auth settings).
  - Kiểm tra A→B trên thiết bị thật: không còn nháp, không còn dữ liệu cũ.
  - Quyết định TTL của báo cáo đã chốt (PR 05).
- [x] **Step 4:** Chạy lại `npm run knowledge:check`. Commit với message `docs(mm-02): record PR 02 evidence and pending cloud checks`.
- [ ] **Step 5:** Push và mở PR vào `develop` khi chủ dự án giao.

---

## PR 03 · MM-03 — fixture BI, telemetry và baseline đo lường

Nhánh: `feat/mm-03-fixtures-telemetry` từ `develop`, sau PR 01 (và PR 04 vì dùng `propertyFixture`). Song song
được với PR 02. Thiết kế:
[design §13.3](./design.md#133-pr-03--mm-03-fixture-bi-telemetry-và-baseline-đo-lường).

### Global Constraints (bổ sung cho PR 03)

- Không gọi DB, không đọc `.env*`, không chạy script đo vào bất kỳ URL nào. Mọi test dùng `#supabase/server` mock.
  Số thật (p50/p95/p99, egress, budget trên DB thật) ghi BLOCKED (DEC-08).
- Không thêm dependency. Script đo là Node ESM thuần, export hàm thuần để test, CLI chỉ chạy khi gọi trực tiếp.
- Không đổi hành vi nghiệp vụ hay payload API. Lỗi D1–D4 (design §13.3) chỉ được đặc tả bằng `it.fails`.
- Telemetry: production không đổi khi không đặt `NUXT_API_PERF_SAMPLE_RATE`; log không chứa path thật, query,
  id người dùng hay số tiền.
- Fixture là dữ liệu giả: không tên, số điện thoại hay địa chỉ thật. Dùng lại `propertyFixture`, không tạo
  fixture BI thứ hai.
- Task chồng V2 P09-4 chỉ cập nhật dòng P09-4, không chép task.

### Review Focus

1. **Fixture khớp brief §5.3:** test tự kiểm của fixture phải ra đúng 142.700.000 / 124.500.000 / 18.200.000 / 9.500.000, 6 và 3 hóa đơn, tỷ lệ thu hiển thị 87,2% và lấp đầy 87,5%. Task 22.
2. **`it.fails` đúng chỗ:** chỉ D1–D4 dùng `.fails`; số chuẩn của Dashboard là test thường và PASS. Task 23.
3. **Không rò định danh:** log telemetry và báo cáo script chỉ có route template; test với path chứa UUID và slug. Task 24, 26.
4. **Budget không nhân theo kích thước:** cùng số round-trip ở S, M, L cho cả năm route. Task 25.
5. **Script không tự chạy vào mạng:** thiếu cờ, thiếu `--base-url`, host lạ, method khác GET đều bị từ chối trước mọi `fetch`. Task 26.

### Task 22: Fixture tài chính BI và bộ sinh S/M/L

**Files:**
- Modify: `tests/__fixtures__/property/buildings.ts` (thêm `room_number`), `tests/__fixtures__/README.md` (mục fixture BI)
- Create: `tests/__fixtures__/property/finance.ts`, `tests/__fixtures__/property/scale.ts`
- Test: `tests/server/property/finance-fixture.test.ts`

**Interfaces:**
- `PropertyFixtureRoom` thêm `room_number: string`; mỗi tòa đánh số `101`, `102`, … theo thứ tự phòng hiện có
  (thuê trước, rồi trống, bảo trì). `id` giữ nguyên để test cũ không đổi.
- `finance.ts`:
  - `BI_AS_OF = '2026-12-19'` (ngày Việt Nam), `BI_AS_OF_INSTANT = '2026-12-19T03:00:00.000Z'` (10:00 giờ Việt Nam).
  - `BiPeriod = { id, building_id, period_year, period_month, status: BillingPeriodStatus }`; kỳ 10 và 11 `closed`, kỳ 12 `collecting`.
  - `BiInvoice = { id, invoice_code, billing_period_id, building_id, room_id, room_number, period_year, period_month, status: InvoiceStatus, total_amount, paid_amount, balance_amount, due_date, overdue_date, supersedes_invoice_id: string | null, superseded_by_invoice_id: string | null, tenant_name, invoice_charges: Array<{ charge_type: 'rent', amount }> }`.
  - `BiPayment = { id, invoice_id, amount, paid_at }`.
  - `biFinanceFixture: { periods: BiPeriod[], invoices: BiInvoice[], payments: BiPayment[] }` đúng bảng design §13.3; id dạng `bi-inv-<tòa>-<phòng>-<yyyymm>`, hóa đơn `void` có hậu tố `-void`.
  - `BI_CANONICAL = { asOf: BI_AS_OF, occupancy: { total: 48, occupied: 42 }, issuedVnd: 142_700_000, collectedVnd: 124_500_000, outstandingVnd: 18_200_000, overdueVnd: 9_500_000, overdueCount: 3, unpaidCount: 6, collectionRate: collected ÷ issued (tỷ lệ chính xác, hiển thị 87,2%), byBuilding: { vinhTan: {...}, thaoDien: {...}, binhThanh: {...} } }` theo bảng brief §5.3.
  - `BI_02_TARGET = { buildingId: 'building-vinh-tan', roomNumber: '101', period: '2026-10', balanceVnd: 3_200_000 }`.
  - `toDashboardSnapshot(options?: { buildings?: ..., extraInvoices?: BiInvoice[] })`: trả đúng dạng `DashboardSourceSnapshot` của repository (buildings `{ id, slug, name }`, rooms, `tenant_count`, ba số hợp đồng, periods, invoices có `invoice_charges`).
  - `toInvoiceBrowseRows(filter?: { status?: 'overdue', today?: string })`: trả dòng dạng `invoice_browse_rows` mà `mapInvoiceBrowseRow` đọc được; `status: 'overdue'` lọc theo đúng điều kiện hiện tại của repository (`issued`, `overdue_date < today`, `balance > 0`).
- `scale.ts`: `buildScaleFixture(size: 'S' | 'M' | 'L')` trả `{ snapshot, browseRows, counts: { buildings, rooms, invoices } }`; số tòa/phòng/hóa đơn theo brief §8.3 (S 5/100/2.400, M 20/500/12.000, L 50/1.500/36.000); sinh tất định từ chỉ số vòng lặp, không `Math.random`, không `Date.now`.

- [x] **Step 1: Viết test thất bại** `finance-fixture.test.ts`:
  - `matches the canonical totals of brief §5.3`: cộng từ `biFinanceFixture.invoices` (bỏ `void`) ra đúng `issuedVnd`, `collectedVnd`, `outstandingVnd`; tỷ lệ thu chính xác, làm tròn một chữ số thập phân bằng 87,2%, lấp đầy 87,5%.
  - `has six unpaid invoices of which three are overdue on 19/12/2026`: lọc `balance_amount > 0` ra 6; thêm `overdue_date < BI_AS_OF` ra 3, tổng 9.500.000.
  - `matches each building row`: từng tòa khớp đã thu, còn thu, quá hạn của bảng brief §5.3.
  - `keeps BI-02 room 101 Vĩnh Tân in period 10/2026 with 3.200.000 outstanding`.
  - `covers BI-06`: có đúng một hóa đơn `partial`, một cặp `void`/phát hành lại trỏ nhau qua `supersedes_invoice_id`/`superseded_by_invoice_id`, một hóa đơn kỳ 12/2026 có `due_date` năm 2027; tổng `payments` theo hóa đơn bằng `paid_amount`.
  - `room numbers are unique per building and start at 101`.
  - `toInvoiceBrowseRows({ status: 'overdue', today: BI_AS_OF })` trả 3 dòng.
  - `buildScaleFixture` trả đúng `counts` cho S, M, L, và hai lần gọi cùng cỡ cho kết quả `toEqual` nhau.
  - `contains no real-looking personal data`: mọi `tenant_name` khớp `/^Người thuê mẫu \d{2}$/`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/property/finance-fixture.test.ts`. Kết quả mong đợi: FAIL (module chưa có).
- [x] **Step 3:** Cài đặt fixture và bộ sinh. Thêm mục "Fixture BI" vào `tests/__fixtures__/README.md`: nguồn brief §5.3, ngày chuẩn, PR 05/07 dùng lại, cấm sửa số chuẩn mà không sửa brief.
- [x] **Step 4:** Chạy `npx vitest run tests/server/property`. Kết quả mong đợi: PASS, test occupancy cũ không đổi.
- [x] **Step 5:** Commit với message `test(fixtures): deterministic BI finance fixture and S/M/L generator`.

### Task 23: Đặc tả Dashboard bằng fixture BI (D1–D4)

**Files:**
- Test: `tests/server/dashboard/bi-fixture.test.ts`

**Interfaces:**
- Consumes: `toDashboardSnapshot`, `BI_CANONICAL`, `biFinanceFixture` (Task 22); `DashboardRepository.getSummary`; `deriveInvoiceListStatus` và `toInvoiceBrowseRows` cho phía danh sách.
- Mock `#supabase/server` như `large-snapshot.test.ts`; `vi.useFakeTimers()` + `vi.setSystemTime(...)`.
- Đặt `process.env.TZ = 'UTC'` trong `beforeAll` (giống runtime Vercel, vitest hiện không cố định TZ) và khôi phục trong `afterAll`; nếu không, D3 phụ thuộc múi giờ máy chạy test.

- [x] **Step 1: Viết test**, tại `BI_AS_OF_INSTANT` (tháng hiện tại 12/2026):
  - Test thường, mong đợi PASS ngay (đặc tả):
    - `revenueBreakdown.totalIssued` là 142.700.000, `totalPaid` là 124.500.000.
    - Tổng `outstandingAmount` trên `billingTrend` là 18.200.000; tổng `overdueAmount` là 9.500.000.
    - Mục `overdue_invoices` của ba tòa có `count` 1 và `amount` 3.200.000, 3.500.000, 2.800.000.
    - Hóa đơn `void` 3.800.000 không có trong tổng nào.
    - `rooms` (cờ `propertySummaryV2` tắt) có `total` 48, `occupied` 42.
  - `it.fails`, mỗi test có comment `// PR 05 lật test này (design §13.3 Dn)`:
    - D1 `overdue alert points at the invoice period, not the current period`: mục quá hạn Vĩnh Tân mang `period` `2026-10`.
    - D2 `December debt keeps its amount in January`: đặt giờ `2027-01-10T03:00:00Z`; mục quá hạn Bình Thạnh có `amount` bằng tổng số dư của các hóa đơn được đếm (≠ 0).
    - D3 `uses the Vietnam business day`: thêm hóa đơn `issued` có `overdue_date = '2026-12-19'`, đặt giờ `2026-12-19T18:00:00Z` (01:00 ngày 20/12 giờ Việt Nam); `deriveInvoiceListStatus(row, '2026-12-20')` là `'overdue'` và Dashboard cũng đếm nó.
    - D4 `partial overdue invoices appear in the drill-down`: tại `2027-01-10`, `count` của mục quá hạn Vĩnh Tân trên Dashboard (hiện là 2: phòng 101 và phòng 102 `partial`) bằng số dòng `toInvoiceBrowseRows({ status: 'overdue', today: '2027-01-10' })` của cùng tòa (hiện là 1).
- [x] **Step 2:** Chạy `npx vitest run tests/server/dashboard/bi-fixture.test.ts`. Kết quả mong đợi: PASS (test thường đạt, bốn `it.fails` đạt vì assertion bên trong FAIL). Nếu một test thường FAIL thì đó là lệch fixture hoặc lỗi mới: dừng, ghi vào `verification.md`, không sửa code nghiệp vụ trong PR 03.
- [x] **Step 3:** Tạm bỏ `.fails` của từng test D1–D4, chạy lại để xác nhận từng assertion thật sự FAIL vì đúng lỗi đó (không phải lỗi dựng dữ liệu); ghi thông báo lỗi ngắn vào commit message; trả lại `.fails`.
- [x] **Step 4:** Commit với message `test(dashboard): characterize BI fixture totals and overdue defects D1-D4`.

### Task 24: Telemetry theo route template và mẫu đại diện

**Files:**
- Modify: `server/utils/performance.ts`, `server/plugins/api-performance.ts`, `nuxt.config.ts` (`runtimeConfig.apiPerfSampleRate`, comment tên biến `NUXT_API_PERF_SAMPLE_RATE`)
- Test: `tests/server/utils/performance.test.ts`, `tests/server/plugins-api-performance.test.ts`

**Interfaces:**
- `performance.ts`:
  - `apiRouteTemplate(event: H3Event): string`: `event.context.matchedRoute?.path` nếu là chuỗi bắt đầu bằng `/api/`; ngược lại `/api/*` (không giữ đoạn nào do client nhập).
  - `parseSampleRate(value: unknown): number`: số trong [0, 1], ngoài ra 0.
  - `classifyApiRecord(input: { slow: boolean, status: number, sampleRate: number, random?: () => number }): 'slow' | 'error' | 'sample' | null`: `status >= 500` → `'error'`; `slow` → `'slow'`; `random() < sampleRate` → `'sample'`; còn lại `null`.
- Plugin: dùng `classifyApiRecord` với `parseSampleRate(useRuntimeConfig().apiPerfSampleRate)`; `null` thì không log; log thêm `kind`, `route: apiRouteTemplate(event)`. Header `server-timing` giữ nguyên định dạng.

- [x] **Step 1: Viết test thất bại.**
  - `performance.test.ts`:
    - `apiRouteTemplate uses the matched route`: `matchedRoute.path = '/api/buildings/:id/summary'`, path thật `/api/buildings/vinh-tan/summary?x=1` → `/api/buildings/:id/summary`.
    - `apiRouteTemplate never returns identifiers without a matched route`: `/api/invoices/0b6f…-uuid/print`, `/api/buildings/vinh-tan` → `/api/invoices/*`, `/api/buildings/*`.
    - `parseSampleRate` với `'0.1'` → 0.1; `'2'`, `'-1'`, `'abc'`, `undefined` → 0.
    - `classifyApiRecord`: bốn nhánh, `random` tiêm vào.
  - `plugins-api-performance.test.ts`:
    - Sửa test cũ `logs the route without the query string`: mong đợi `route: '/api/search'` vẫn đạt khi `matchedRoute.path = '/api/search'`.
    - `logs a template, never the concrete path`: path `/api/buildings/vinh-tan/summary`, `matchedRoute.path` như trên; chuỗi JSON của mọi tham số `console.warn` không chứa `vinh-tan`.
    - `logs a sampled fast request only when the sample rate allows it`: rate 0 → không log; rate 1 → log với `kind: 'sample'`.
    - `keeps logging slow and 5xx requests with kind slow and error`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/utils/performance.test.ts tests/server/plugins-api-performance.test.ts`. Kết quả mong đợi: các test mới FAIL.
- [x] **Step 3:** Cài đặt. `runtimeConfig.apiPerfSampleRate: process.env.NUXT_API_PERF_SAMPLE_RATE ?? '0'` (server-only, không đặt trong `public`).
- [x] **Step 4:** Chạy lại lệnh ở Step 2 rồi `npx vitest run tests/server`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(telemetry): route templates and opt-in representative sampling`.

### Task 25: Query và payload budget cho Dashboard, Building Detail, công nợ (MM-G14)

**Files:**
- Create: `tests/server/performance/fake-supabase.ts`, `tests/server/performance/budgets.ts`
- Test: `tests/server/performance/query-budget.test.ts`

**Interfaces:**
- `fake-supabase.ts`: `createFakeSupabase(config: { tables?: Record<string, unknown[]>, rpc?: Record<string, unknown>, counts?: Record<string, number> })` trả client giả có `from(table)` và `rpc(name, args)`; builder chuỗi (`select`, `eq`, `in`, `or`, `order`, `range`, `maybeSingle`, `single`, `limit`, `is`, `not`, `gte`, `lte`) trả chính nó; `then` resolve `{ data, error: null, count }`. Không lọc dữ liệu. Ghi lại `calls: Array<{ kind: 'from' | 'rpc', name: string }>`.
- `budgets.ts`: `QUERY_BUDGET: Record<'dashboard.summary' | 'buildings.get' | 'buildings.summary' | 'rooms.listByBuilding' | 'invoices.listOverdue', number>`; mỗi số kèm comment ngày đo và "chỉ được giảm".
- Test gọi service/facade với `event = { method: 'GET', context: {} }`, user owner được gán đủ tòa của fixture; `vi.mock('#supabase/server', () => ({ serverSupabaseServiceRole: () => fake }))`; số đo lấy từ `event.context.apiPerformance.dbRoundTrips`.

- [x] **Step 1: Viết test** `query-budget.test.ts`, mỗi route chạy với fixture BI, S, M, L (`buildScaleFixture`):
  - `dashboard summary uses the same number of round-trips at every size` (`DashboardService.getSummary`, cache đã `clearDashboardSummaryCache()` trước mỗi lần).
  - `building detail uses the same number of round-trips at every size` (`getBuilding`, `getBuildingSummary`, `listRooms` của facade Property, tách thành ba số).
  - `overdue invoice list uses the same number of round-trips at every size` (`InvoiceQueryService.list` với `status: ['overdue']`, trang 1, 50 dòng).
  - Mỗi route: số ở cỡ L `<= QUERY_BUDGET[...]` và bằng số ở cỡ BI.
  - `dashboard payload does not grow with invoice count`: cùng tòa và phòng, hóa đơn ×1 và ×10; `JSON.stringify(data).length` của bản ×10 không vượt bản ×1 quá 5% (chỉ chữ số đổi).
  - `records snapshot sizes for MM-G20 and MM-G17`: tính `Buffer.byteLength(JSON.stringify(snapshot))` cho S/M/L, assert tăng dần, và `console.info` một dòng `[mm03-snapshot-bytes] S=… M=… L=…` (chỉ số byte, không dữ liệu).
- [x] **Step 2:** Chạy `npx vitest run tests/server/performance/query-budget.test.ts` với `QUERY_BUDGET` tạm đặt 0. Kết quả mong đợi: FAIL ở assertion budget, thông báo cho biết số đo thật của từng route. Nếu số round-trip khác nhau giữa các cỡ thì đó là lỗi MM-G14: ghi vào `verification.md`, đánh dấu test đó `it.fails` với comment `PR 05`, không sửa code nghiệp vụ.
- [x] **Step 3:** Ghi số đo vào `QUERY_BUDGET`. Chạy lại. Kết quả mong đợi: PASS. Ghi dòng `[mm03-snapshot-bytes]` vào ghi chú cho Task 28.
- [x] **Step 4:** Chạy `npx vitest run tests/server/dashboard tests/server/property tests/server/performance`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `test(perf): query-count and payload budgets for dashboard, building detail and debt list`.

### Task 26: Script đo `scripts/perf/measure-api.mjs`

**Files:**
- Create: `scripts/perf/measure-api.mjs`
- Delete: `scripts/benchmark-api-performance.mjs`
- Modify: `package.json` (`"perf:measure": "node scripts/perf/measure-api.mjs"`), `docs/development/testing.md` (mục "Đo baseline hiệu năng")
- Test: `tests/scripts/perf-measure-api.test.ts`

**Interfaces** (export từ script; CLI chạy khi `import.meta.url === pathToFileURL(process.argv[1]).href`):
- `percentile(values: number[], p: number): number | null` (nearest-rank, mảng rỗng → `null`).
- `parseServerTiming(header: string): { appMs: number | null, dbMs: number | null, dbRoundTrips: number | null }`, đọc `desc="N round-trips"`.
- `parseLogLines(text: string): { records: ApiRecord[], rejectedRoutes: number, invalidLines: number }`; nhận dòng JSON thuần hoặc dòng có tiền tố `[api-performance]`; route có UUID hoặc chữ số bị loại.
- `summarize(records): Array<{ key: 'METHOD /template', count, p50Ms, p95Ms, p99Ms, errorRate, status429, coldStarts, dbRoundTripsP95, dbRoundTripsMax, responseBytesP95, responseBytesMax }>`.
- `assertRunAllowed(args: { baseUrl?: string, confirmIsolated: boolean, allowHost?: string, routes: Array<{ template: string, path: string, method?: string }> }): URL`: thiếu cờ → lỗi chứa `--i-confirm-isolated-environment`; thiếu `baseUrl` → lỗi; host khác `localhost`/`127.0.0.1` mà `allowHost` không trùng → lỗi; `method` khác `GET` → lỗi; `template` chứa chữ số → lỗi.
- `runSequential({ url, routes, iterations, cookie, fetchImpl })`: tuần tự; mẫu đầu mỗi route `cold: true`; trả mẫu `{ template, ms, status, bytes, appMs, dbRoundTrips, cold }`, không giữ `path`.
- CLI: `summarize --log <file>`; `run --base-url <url> --routes <file.json> [--iterations 30] [--allow-host <h>] --i-confirm-isolated-environment`; cookie từ `MEASURE_COOKIE`; in JSON một dòng mỗi route ra stdout, gồm `runtime: { node: process.version, iterations, startedAt }`.

- [x] **Step 1: Viết test thất bại** `perf-measure-api.test.ts`:
  - `percentile` với `[1..100]`: p50 50, p95 95, p99 99; `[]` → `null`.
  - `parseServerTiming('app;dur=12.5, db;dur=4.0;desc="3 round-trips"')` → `{ appMs: 12.5, dbMs: 4, dbRoundTrips: 3 }` (lỗi regex cũ, design §13.3 phát hiện 3).
  - `parseLogLines` nhận cả hai dạng dòng, loại route `/api/buildings/0b6f…` và `/api/invoices/INV-2026-001`, đếm dòng hỏng.
  - `summarize` tách cold, tính `errorRate` từ `status >= 500`, đếm 429.
  - `assertRunAllowed` từ chối năm ca ở trên; chấp nhận `https://localhost:3000` có cờ.
  - `refuses before any network call`: `fetchImpl = vi.fn()`; CLI `run` thiếu cờ trả exit khác 0 và `fetchImpl` không được gọi (chạy qua hàm `main(argv, { fetchImpl })` được export).
  - `never prints the concrete path or cookie`: `runSequential` với `fetchImpl` giả, path `/api/buildings/vinh-tan/summary`, cookie `secret`; JSON kết quả không chứa `vinh-tan` hay `secret`.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/perf-measure-api.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt script, xóa script cũ, thêm `perf:measure`. Viết mục "Đo baseline hiệu năng" trong `docs/development/testing.md`: chỉ chạy trên môi trường tách biệt (DEC-08); cách lấy log mẫu (`NUXT_API_PERF_SAMPLE_RATE`); ví dụ file routes với `{ template, path }`; cấm dùng `scripts/dashboard-spike*.mjs` để lấy baseline; ghi kết quả vào `baseline.md` §10.
- [x] **Step 4:** Chạy lại lệnh ở Step 2, rồi `node scripts/perf/measure-api.mjs run --base-url https://localhost:3000 --routes /dev/null` và kiểm exit khác 0 với thông báo thiếu cờ (không có request nào được gửi). Kết quả mong đợi: PASS và từ chối đúng.
- [x] **Step 5:** Commit với message `feat(perf): guarded sequential measurement and log summary script`.

### Task 27: Spec Playwright đo trình duyệt (chạy PENDING)

**Files:**
- Create: `tests/e2e/mm03-perf-timing.spec.ts`
- Test: `tests/scripts/e2e-safety.test.ts` (thêm một ca tĩnh)

**Interfaces:**
- Theo mẫu `w5b3-excel-export.spec.ts`: `assertLocalBaseUrl`, `loginAs(page, 'admin')`, `expectQaBuilding(page.request, qa)`.
- Hai lượt cho mỗi trang (`/dashboard?data_scope=qa`, `/dashboard/buildings/<qa>`): lượt 1 cold, lượt 2 sau `page.reload()`. Ghi `performance.getEntriesByType('navigation')[0]` (`responseStart`, `domContentLoadedEventEnd`, `loadEventEnd`), số request `/api/`, tổng `encodedBodySize` của `/api/`, `server-timing` `app` và round-trip của từng response `/api/`. Ghi file JSON vào `testInfo.outputPath('mm03-perf.json')` với route template (`/dashboard`, `/dashboard/buildings/:id`), không ghi id tòa.
- Chỉ đọc: không click nút ghi, không gửi form.

- [x] **Step 1: Viết test tĩnh thất bại** trong `e2e-safety.test.ts` › `mm03 perf spec is read-only and redacts ids`: đọc nội dung spec; có `assertLocalBaseUrl`, `expectQaBuilding`; không có `method: 'POST'|'PUT'|'PATCH'|'DELETE'`, `.fill(`, `getByRole('button'`; chuỗi ghi ra file không nội suy biến `qa`.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/e2e-safety.test.ts`. Kết quả mong đợi: FAIL (file chưa có).
- [x] **Step 3:** Viết spec. Không chạy (cần phiên thật). Chạy `npx playwright test --list --project=qa mm03-perf-timing` để kiểm biên dịch; nếu lệnh đòi biến môi trường hay trình duyệt chưa cài thì ghi PENDING, không cài gì.
- [x] **Step 4:** Chạy lại lệnh ở Step 2. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `test(e2e): read-only browser timing spec for dashboard and building detail`.

### Task 28: Đóng PR 03

**Files:**
- Modify:
  - `docs/changes/modular-monolith-ai-foundation/verification.md` (mục PR 03)
  - `docs/changes/modular-monolith-ai-foundation/baseline.md` (thêm §10 "Baseline hiệu năng (MM-03)"; trạng thái MM-G09, G14, G17, G20 trong bảng §7)
  - `docs/changes/zeno-house-v2-optimization/implementation-plan.md` (P09-4: một câu liên kết công cụ MM-03, số thật BLOCKED)
  - `docs/changes/zeno-house-v2-optimization/risk-register.md` (R-014: thêm công cụ đã có, chưa đóng)

- [x] **Step 1:** Chạy `npm run check:boundaries`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run knowledge:check`. Tất cả phải PASS; `check:boundaries` không thêm mục baseline.
- [x] **Step 2:** `baseline.md` §10: bảng route × (p50, p95, p99, cold, round-trip, bytes, egress) cho Dashboard, Building Detail (ba endpoint), danh sách công nợ; cột round-trip điền `QUERY_BUDGET` (nguồn: test mock, V3); các cột thời gian và egress ghi `BLOCKED (DEC-08)` kèm lệnh `npm run perf:measure -- run …` cần chạy; dòng `[mm03-snapshot-bytes]` của Task 25; phương pháp egress theo design §13.3. Bảng §7: MM-G09 "Một phần: công cụ và telemetry (PR 03); số thật BLOCKED", MM-G14 "Một phần: budget có test (PR 03); so trên DB thật BLOCKED", MM-G17 "Một phần: phương pháp (PR 03); số PR 08", MM-G20 "Đặc tả D1–D4 (PR 03); sửa PR 05".
- [x] **Step 3:** `verification.md`, mục PR 03: SHA, lệnh đã chạy, kết quả theo mục (fixture, D1–D4 với thông báo FAIL ở Task 23 Step 3, telemetry, budget, script, spec), mức bằng chứng (V1–V3 từ test; V4, V5, V7 PENDING hoặc N/A; tải BLOCKED), checklist cho chủ dự án:
  - Chạy `npx playwright test --project=qa mm03-perf-timing` trên máy có phiên E2E, đính kèm `mm03-perf.json`.
  - Khi có môi trường tách biệt: đặt `NUXT_API_PERF_SAMPLE_RATE=1`, chạy `npm run perf:measure -- run --base-url … --routes … --i-confirm-isolated-environment` cho ba luồng, ghi vào `baseline.md` §10.
  - Xác nhận một dòng log mẫu trên runtime Vercel có `route` dạng template.
- [x] **Step 4:** Cập nhật V2 P09-4 và R-014 như phần Files. Chạy lại `npm run knowledge:check`. Commit với message `docs(mm-03): record PR 03 evidence and blocked baseline numbers`.
- [ ] **Step 5:** Push và mở PR vào `develop` khi chủ dự án giao.

---

## PR 05 · MM-04A/06 — overdue drill-down theo kỳ hóa đơn, đếm một lượt, `finance` trong summary

Nhánh: `feat/mm-05-overdue-finance` từ `develop`, sau PR 03 và PR 04. Thiết kế:
[design §13.5](./design.md#135-pr-05--mm-04a06-overdue-drill-down-đếm-một-lượt-và-finance-trong-summary).
Nghiệm thu: BI-02, BI-06 (brief §5.3) ở mức service/component; trình duyệt PENDING.

### Global Constraints (bổ sung cho PR 05)

- Migration `dashboard_source_snapshot_v2` chỉ là file; không áp, không `db push`, không sinh lại
  `database.types.ts`. Code gọi nó chỉ khi `NUXT_DASHBOARD_SNAPSHOT_V2=true`; hàm vắng mặt thì quay về v1.
- `finance` chỉ có khi `NUXT_BUILDING_FINANCE_SUMMARY=true` và `can(user, 'billing.read')`. Hai cờ là server
  runtime config, mặc định tắt, đọc mỗi request.
- Tiền là số nguyên VND an toàn (`Number.isSafeInteger`); giá trị khác làm Finance trả cảnh báo, không làm tròn.
  Log không có số tiền, id tòa hay id hóa đơn.
- Một quy tắc quá hạn (`app/utils/billing/overdue.ts`); không viết lại điều kiện quá hạn ở nơi khác.
- `QUERY_BUDGET` hiện có không tăng. Khóa mới `buildings.summary.finance` = 6 phải có lý do trong comment.
- `it.fails` D1–D4 chỉ được bỏ `.fails` trong task sửa đúng lỗi đó; `toInvoiceBrowseRows` không còn tự lọc.
- UI chỉ: đích liên kết, nhãn kỳ, "Tất cả năm" ở bộ lọc hóa đơn, nhãn tỷ lệ thu. Theo
  `.agents/skills/zeno-house/references/ui-polish-workflow.md` (mức "existing UI, focused"); không bố cục mới
  (PR 06, DEC-11).
- `npm run check:boundaries` không thêm mục baseline; file mới phải có owner.

### Review Focus

1. **D4 qua truy vấn thật:** bộ lọc PostgREST của danh sách và `isOverdueInvoice` cho cùng tập dòng trên fixture BI, gồm `partial`. Task 29.
2. **Nợ tháng 12 tại 10/01/2027:** v1 giả lập làm mất (test legacy ghi rõ), v2 giả lập giữ đủ 5.000.000 ₫ Bình Thạnh; migration thu hồi `EXECUTE`. Task 30, 31.
3. **Liên kết BI-02:** mục Vĩnh Tân mở danh sách mọi năm của tòa, ra đúng phòng 101 kỳ 10/2026, 3.200.000 ₫; URL toàn bộ ra đúng 3 dòng, 9.500.000 ₫. Task 32.
4. **Finance:** đối soát `closing = opening + billed − collected` trên từng tòa BI; `void`/phát hành lại; thu lúc 00:30 giờ Việt Nam ngày 01/12 thuộc tháng 12; `overdue ≤ closing`. Task 33.
5. **Bốn trạng thái và quyền:** không quyền → không có khóa; lỗi → cảnh báo, occupancy vẫn có; rỗng → `null`; 404 cho tòa ngoài phạm vi trước mọi truy vấn Finance. Task 34.

### Task 29: Một quy tắc quá hạn, sửa D4 qua repository thật

**Files:**
- Create: `app/utils/billing/overdue.ts`, `tests/server/performance/postgrest-eval.ts`
- Modify: `server/repositories/invoices.ts` (`invoiceStatusFilter`), `server/services/billing/invoice-query.ts`
  (`deriveInvoiceListStatus`), `app/utils/tenant-portal/invoice-statement.ts` (`isOverdueTenantInvoice` gọi quy tắc chung),
  `tests/__fixtures__/property/finance.ts` (`toInvoiceBrowseRows` bỏ tham số lọc), `tests/server/property/finance-fixture.test.ts`,
  `tests/server/performance/query-budget.test.ts`
- Test: `tests/utils/billing-overdue.test.ts`, `tests/server/dashboard/bi-fixture.test.ts` (D4)

**Interfaces:**
- `overdue.ts`: `PAYABLE_INVOICE_STATUSES: readonly ['issued', 'partial', 'overdue']`;
  `isOverdueInvoice(input: { status: string, balance: number, overdueDate: string | null }, today: string): boolean`;
  `overdueInvoiceFilter(today: string): string` trả `and(status.in.(issued,partial,overdue),overdue_date.lt.<today>,balance_amount.gt.0)`,
  dựng từ `PAYABLE_INVOICE_STATUSES`; `today` phải khớp `/^\d{4}-\d{2}-\d{2}$/`, sai thì ném `RangeError`.
- `postgrest-eval.ts` (chỉ test): `applyPostgrestOps(rows: Record<string, unknown>[], ops: FakeChainOp[]): Record<string, unknown>[]`,
  hỗ trợ `eq`, `neq`, `in`, `lt`, `lte`, `gt`, `gte`, `is`, `range`, cột lồng dạng `a.b.c` (bảng nhúng), và `or` với các nhánh
  `col.op.value`, `col.in.(a,b)`, `and(...)`; nhiều lời gọi `or` nối bằng AND như PostgREST. Toán tử lạ ném lỗi, không bỏ qua.
- `toInvoiceBrowseRows(): BiBrowseRow[]` không còn `filter`.

- [x] **Step 1: Viết test thất bại.**
  - `billing-overdue.test.ts`: `partial` có số dư và quá hạn → `true`; `issued` ngày quá hạn bằng `today` → `false`;
    `paid`, `void`, `draft` → `false`; số dư 0 → `false`; `overdueDate` null → `false`; `overdueInvoiceFilter('2026-12-19')` đúng chuỗi trên;
    `overdueInvoiceFilter('19/12/2026')` ném `RangeError`.
  - `postgrest-eval` tự kiểm: `or('status.in.(issued,partial)')` + `eq('building_id', x)` lọc đúng; toán tử `ilike` trong `or` ném lỗi.
  - D4 trong `bi-fixture.test.ts`: bỏ `.fails`; thay `toInvoiceBrowseRows({ status })` bằng `InvoiceQueryService.list(event, owner, { status: ['overdue'], building_id: vinhTan.id, page: 1, page_size: 50 })`
    với `createFakeSupabase` có `invoice_browse_rows: ops => applyPostgrestOps(toInvoiceBrowseRows(), ops)` và giờ hệ thống
    `2027-01-10T03:00:00.000Z`; giữ các assertion: Dashboard `count` 2, danh sách chứa `bi-inv-vinh-tan-102-202612`, `count` bằng số dòng.
  - `invoice-query` test mới `derives overdue for a part-paid invoice`: `partial`, số dư 3.000.000, quá hạn hôm qua → `'overdue'`.
- [x] **Step 2:** Chạy `npx vitest run tests/utils/billing-overdue.test.ts tests/server/dashboard/bi-fixture.test.ts`. Kết quả mong đợi: FAIL (module chưa có; D4 ra `expected 2 to be 1`).
- [x] **Step 3:** Cài đặt. `invoiceStatusFilter` dùng `overdueInvoiceFilter(today)`; `deriveInvoiceListStatus` và
  `isOverdueTenantInvoice` gọi `isOverdueInvoice` (portal giữ nhánh `status === 'overdue'` lưu sẵn, test portal cũ phải PASS
  nguyên trạng). Sửa `finance-fixture.test.ts` (3 dòng = lọc `isOverdueInvoice` trên `toInvoiceBrowseRows()`) và
  `query-budget.test.ts` (trang BI = cùng phép lọc).
- [x] **Step 4:** Chạy `npx vitest run tests/utils tests/server/billing tests/server/dashboard tests/server/property tests/server/performance tests/components/invoices`.
  Kết quả mong đợi: PASS; `invoices.listOverdue` vẫn 3 round-trip; D1–D3 vẫn là `it.fails`.
- [x] **Step 5:** Commit với message `fix(billing): one overdue rule for list, badge, portal and dashboard (D4)`.

### Task 30: Dashboard theo ngày Việt Nam, đếm quá hạn một lượt (D1, D3, MM-G20)

**Files:**
- Modify: `server/repositories/dashboard/index.ts`, `server/services/dashboard/index.ts` (`dashboardCacheKey`), `app/types/dashboard.ts`
  (`PendingOperation.periodCount?: number`), `tests/__fixtures__/property/finance.ts` (`toDashboardSnapshot` giả lập RPC),
  `tests/server/dashboard/cache.test.ts`
- Test: `tests/server/dashboard/bi-fixture.test.ts`, `tests/server/dashboard/overdue-aggregation.test.ts`

**Interfaces:**
- `toDashboardSnapshot(options?: { buildings?, extraInvoices?, currentYear?: number, rpc?: 'v1' | 'v2' })`: mặc định
  `currentYear: 2026`, `rpc: 'v1'`. `v1` giữ đúng điều kiện SQL v1: chỉ kỳ có `period_year = currentYear` và hóa đơn của các kỳ đó.
  `v2` theo design §13.5 (thêm kỳ và hóa đơn còn nợ của năm trước, `invoice_charges: []` cho hóa đơn ngoài năm).
- Repository: `businessClock(now = new Date())` (export) trả `{ today, year, month, expiringSoon, expiringUrgent }` theo
  `vietnamDateISO`; cộng ngày bằng `Date.UTC` trên chuỗi ngày. Hàm thuần `aggregateOverdueByBuilding(invoices, periodById, today)`
  (export) trả `Map<buildingId, { count, amount, oldestPeriod, periodCount }>` trong một lượt riêng (không có vòng tòa × hóa đơn), dùng `isOverdueInvoice`.
- Mục `overdue_invoices`: `period = oldestPeriod`, `periodCount`, `count`, `amount`. Quá hạn không còn phụ thuộc cửa sổ năm.
- `dashboardCacheKey` dùng `vietnamDateISO(now)`.

- [x] **Step 1: Viết test thất bại.**
  - Sửa D2 để gọi `toDashboardSnapshot({ currentYear: 2027 })` (giả lập v1); vẫn `it.fails`.
  - Bỏ `.fails` của D1 và D3.
  - `overdue-aggregation.test.ts`: `aggregateOverdueByBuilding` với tòa có quá hạn ở kỳ 2026-10 và 2026-11 → `oldestPeriod '2026-10'`,
    `periodCount 2`; hóa đơn `void` và `paid` không đếm; 10.000 hóa đơn trên 50 tòa: hàm duyệt mỗi hóa đơn đúng một lần
    (đếm qua `periodById.get` spy bằng số hóa đơn).
  - `businessClock(new Date('2026-12-31T17:30:00Z'))` → `today '2027-01-01'`, `year 2027`, `month 1`, `expiringUrgent '2027-01-08'`.
  - `legacy snapshot drops previous-year debt`: tại `2027-01-10`, `rpc: 'v1'` → không có mục quá hạn Bình Thạnh (giới hạn đã biết, chỉ v2 sửa).
  - `cache.test.ts`: khóa ở `2026-12-19T18:00:00Z` chứa ngày `2026-12-20`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/dashboard`. Kết quả mong đợi: D1 FAIL `expected '2026-12' to be '2026-10'`, D3 FAIL `expected 1 to be 2`, test mới FAIL.
- [x] **Step 3:** Cài đặt: một lượt cho mỗi mối quan tâm (biểu đồ/doanh thu, quá hạn); xóa vòng `buildings × invoices`; nhánh phạm vi rỗng dùng `businessClock`.
  Test số chuẩn của PR 03 (142.700.000, 124.500.000, 18.200.000, 9.500.000) không được đổi.
- [x] **Step 4:** Chạy `npx vitest run tests/server/dashboard tests/server/performance tests/server/security/multi-instance-cache.test.ts`.
  Kết quả mong đợi: PASS; D2 vẫn `it.fails`; `dashboard.summary` vẫn 4.
- [x] **Step 5:** Commit với message `fix(dashboard): Vietnam business day and one-pass overdue by oldest period (D1, D3, MM-G20)`.

### Task 31: `dashboard_source_snapshot_v2` sau cờ, sửa D2

**Files:**
- Create: `supabase/migrations/20261221090000_dashboard_source_snapshot_v2.sql`, `supabase/tests/mm05-dashboard-snapshot-v2.sql`,
  `server/services/dashboard/flags.ts`
- Modify: `server/repositories/dashboard/index.ts`, `nuxt.config.ts` (`runtimeConfig.dashboardSnapshotV2`, comment `NUXT_DASHBOARD_SNAPSHOT_V2`),
  `tests/server/performance/query-budget.test.ts`
- Test: `tests/config/dashboard-snapshot-v2-migration.test.ts`, `tests/server/dashboard/bi-fixture.test.ts`, `tests/server/dashboard/snapshot-version.test.ts`

**Interfaces:**
- `dashboardSnapshotV2Enabled(): boolean` → `useRuntimeConfig().dashboardSnapshotV2 === true`.
- `nuxt.config.ts`: `dashboardSnapshotV2: process.env.NUXT_DASHBOARD_SNAPSHOT_V2 === "true"` (không đặt trong `public`).
- Repository: cờ bật → `rpc('dashboard_source_snapshot_v2', sameArgs)`; lỗi có `code` `PGRST202` hoặc `42883` → `console.warn('[dashboard] SNAPSHOT_V2_MISSING')`
  một lần mỗi instance rồi gọi v1; lỗi khác → `throwInternal` như cũ.
- Migration: theo design §13.5; bắt đầu bằng `begin; set local lock_timeout = '5s';`, kết thúc bằng `commit;`; `create or replace function public.dashboard_source_snapshot_v2(uuid[], integer, integer, date, date, date)`;
  `revoke all ... from public, anon, authenticated; grant execute ... to service_role;`. Không đổi v1.
- SQL test theo mẫu `supabase/tests/r4-list-search-match-ids.sql`: dữ liệu giả, tạo trong transaction, kết thúc `rollback`;
  CHECK 1 hóa đơn còn nợ năm trước có mặt; CHECK 2 hóa đơn đã trả năm trước vắng mặt; CHECK 3 `void` năm trước vắng mặt;
  CHECK 4 tòa ngoài `p_building_ids` vắng mặt; CHECK 5 khóa dòng hóa đơn đúng tập 7 khóa. Ghi chú negative control: bỏ nhánh `union` thì FAIL ở CHECK 1.

- [x] **Step 1: Viết test thất bại.**
  - `dashboard-snapshot-v2-migration.test.ts` (tĩnh, đọc file): có `security invoker`, `set search_path = ''`, `revoke all on function public.dashboard_source_snapshot_v2`,
    `grant execute ... to service_role`, không có `to_jsonb(i)`, không chứa `dashboard_source_snapshot(` không hậu tố trong lệnh `create`; có điều kiện `balance_amount > 0`.
    Test tĩnh R-019 hiện có (`tests/server/security/r019-grants-migration.test.ts`) phải PASS với file mới.
  - D2: bỏ `.fails`, bật cờ, rpc trả `toDashboardSnapshot({ currentYear: 2027, rpc: 'v2' })`; mong đợi `amount` 5.000.000, `count` 2, `period '2026-11'`, `periodCount 2`.
  - D4 chuyển sang cùng snapshot v2 với cờ bật (dữ liệu tháng 1/2027 nhất quán với SQL); assertion giữ nguyên.
  - `snapshot-version.test.ts`: cờ tắt → gọi `dashboard_source_snapshot`; cờ bật → `_v2`; v2 trả `{ code: 'PGRST202' }` → gọi v1, cảnh báo một lần qua hai request; lỗi `XX000` → 500.
  - `query-budget.test.ts`: chạy `dashboard.summary` với cờ tắt và bật; cả hai `<= 4` và bằng nhau ở BI, S, M, L.
  - Ghi kích thước: `[mm05-snapshot-bytes] v1 S=… M=… L=… v2 S=… M=… L=…` (chỉ số byte).
- [x] **Step 2:** Chạy `npx vitest run tests/config/dashboard-snapshot-v2-migration.test.ts tests/server/dashboard`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Viết migration, SQL test, cờ, nhánh repository. Không chạy SQL ở đâu cả.
- [x] **Step 4:** Chạy lại Step 2, rồi `npx vitest run tests/server/performance tests/server/security`. Kết quả mong đợi: PASS; ghi dòng `[mm05-snapshot-bytes]` cho Task 35.
- [x] **Step 5:** Commit với message `feat(dashboard): flagged snapshot v2 keeps prior-year debt, migration file only (D2)`.

### Task 32: Liên kết drill-down và "Tất cả năm" ở danh sách hóa đơn (BI-02, UI)

**Files:**
- Modify: `app/utils/routes/operational.ts` (`pendingOperationPath`), `app/utils/constants/dashboard-operations.ts` (`pendingOperationPeriodLabel`),
  `app/components/dashboard/DashboardPendingList.vue`, `app/components/dashboard/DashboardOperationsPopover.vue`,
  `app/components/dashboard/DashboardCollectionDonut.vue` (nhãn), `app/composables/invoices/useInvoiceList.ts`,
  `app/components/invoices/InvoiceFilterBar.vue`, `app/pages/dashboard/invoices/index.vue`
- Test: `tests/utils/operational-routes.test.ts`, `tests/components/DashboardPendingList.test.ts`, `tests/components/DashboardOperationsPopover.test.ts`,
  `tests/components/DashboardCollectionDonut.test.ts`, `tests/components/invoices/invoice-filter-all-years.test.ts`, `tests/server/dashboard/bi-02-drilldown.test.ts`

**Interfaces:**
- `PendingOperationLike` thêm `type?: PendingOperation['type']`. `overdue_invoices` → `/dashboard/invoices?building_id=<id>&status=overdue&period_year=all`
  (`building_id` là id, khớp giá trị của ô chọn tòa). Loại khác giữ `billingWorkspacePath`.
- `pendingOperationPeriodLabel(item)`: `overdue_invoices` có `periodCount > 1` → `Từ 10/2026`; còn lại `formatPeriodDisplay(period)`.
- `useInvoiceList`: `allYears` ref; `period_year=all` trong URL → `allYears = true`, API không gửi `period_year`, `period_month`; `buildQuery` ghi lại `period_year=all`;
  `hasActiveFilters` tính `allYears`; `resetFilters` tắt nó.
- `InvoiceFilterBar`: v-model `allYears`; ô Năm có lựa chọn đầu "Tất cả năm"; khi chọn, ô Tháng và công tắc "Tất cả tháng trong năm" bị vô hiệu; `activeFilterCount` đếm một bộ lọc.
- Donut: tiêu đề "Tỷ lệ thu hóa đơn tháng này".

- [x] **Step 1: Đọc theo UI polish workflow** (`docs/architecture/frontend.md`, `docs/ui-patterns/design-system.md`, SKILL.md của `frontend-design` và Hallmark). Hướng: giữ nguyên bố cục, chỉ đổi đích và nhãn; trạng thái bị ảnh hưởng: mặc định, focus-visible, disabled của ô Tháng, rỗng của danh sách khi lọc mọi năm, 360 px.
- [x] **Step 2: Viết test thất bại.**
  - `operational-routes`: mục quá hạn → URL trên; `missing_readings` giữ `/dashboard/billing/toa-a/2026-06`.
  - `DashboardPendingList`/`Popover`: `href` của mục quá hạn trỏ danh sách hóa đơn; nhãn "Từ 10/2026" khi `periodCount 2`, "10/2026" khi 1.
  - `invoice-filter-all-years`: mount trang với `?status=overdue&period_year=all` → request `/api/invoices` không có `period_year`/`period_month`; ô Tháng `disabled`; đặt lại bộ lọc → năm hiện tại.
  - `bi-02-drilldown.test.ts` (service, fake Supabase + `applyPostgrestOps`, giờ `BI_AS_OF_INSTANT`): lấy URL của từng mục quá hạn Dashboard, parse bằng `invoiceListQuerySchema`,
    gọi `InvoiceQueryService.list`; mục Vĩnh Tân ra đúng 1 dòng phòng 101, `period_year 2026`, `period_month 10`, `balance_amount 3_200_000`;
    URL `/dashboard/invoices?status=overdue&period_year=all` (không tòa) ra đúng 3 dòng, tổng `balance_amount` 9.500.000.
  - Donut: tiêu đề mới.
- [x] **Step 3:** Chạy `npx vitest run tests/utils/operational-routes.test.ts tests/components tests/server/dashboard/bi-02-drilldown.test.ts`. Kết quả mong đợi: FAIL ở các test mới.
- [x] **Step 4:** Cài đặt bằng primitive hiện có (`UiSelect`, `UiToggle`); không thêm token hay primitive. Rà Hallmark: nhãn trung thực ("Tất cả năm", "Từ 10/2026"), không màu là tín hiệu duy nhất.
- [x] **Step 5:** Chạy lại Step 3 rồi `npm run typecheck`. Kết quả mong đợi: PASS. Kiểm tra trên trình duyệt 360/1440 px: PENDING (không có phiên), ghi cho Task 35.
- [x] **Step 6:** Commit với message `fix(dashboard): overdue alerts open the all-years overdue invoice list (BI-02, D1)`.

### Task 33: Quy tắc Finance thuần và fixture

**Files:**
- Create: `app/types/finance.ts`, `server/domains/finance/rules.ts`
- Modify: `tests/__fixtures__/property/finance.ts` (`BI_FINANCE_EXPECTED`, `toReceivableInputs`)
- Test: `tests/server/finance/rules.test.ts`

**Interfaces:**
- `app/types/finance.ts`: `BuildingFinance = { openingBalanceVnd, netBilledVnd, netCollectedVnd, closingBalanceVnd, overdueVnd, overdueCount }` (number);
  `ReceivableInvoice = { id, status, periodYear, periodMonth, totalVnd, balanceVnd, overdueDate: string | null }`;
  `ReceivablePayment = { invoiceId, amountVnd, paidAt: string, deleted: boolean }`.
- `rules.ts`: `toSafeVnd(value: unknown): number` (chuỗi số nguyên hoặc số nguyên an toàn; khác → `RangeError`);
  `vietnamDateOfInstant(iso: string): string`;
  `computeBuildingFinance(input: { period: { year, month }, today: string, invoices: ReceivableInvoice[], payments: ReceivablePayment[] }): { finance: BuildingFinance | null, reconciles: boolean }`
  theo design §13.5; `finance: null` khi không có hóa đơn hay khoản thu nào trong phạm vi.
- Fixture: `BI_FINANCE_EXPECTED` tại `2026-12-19`, kỳ `2026-12`: Vĩnh Tân `{ 3_200_000, 21_500_000, 18_500_000, 6_200_000, 3_200_000, 1 }`,
  Thảo Điền `{ 3_500_000, 3_500_000, 0, 7_000_000, 3_500_000, 1 }`, Bình Thạnh `{ 2_800_000, 2_200_000, 0, 5_000_000, 2_800_000, 1 }`
  (thứ tự trường như `BuildingFinance`). `toReceivableInputs(buildingKey)` chuyển hóa đơn và khoản thu của fixture.

- [x] **Step 1: Viết test thất bại** `rules.test.ts`:
  - `matches BI_FINANCE_EXPECTED for each building`; tổng `closingBalanceVnd` ba tòa là 18.200.000 (= `BI_CANONICAL.outstandingVnd`).
  - `reconciles opening + billed − collected to closing` cho mỗi tòa.
  - `BI-06 at 2027-01-10`: Bình Thạnh kỳ `2027-01` → opening 5.000.000, billed 0, collected 0, closing 5.000.000, overdue 5.000.000, count 2.
  - `excludes void and counts the reissue once`: Thảo Điền `netBilledVnd` 3.500.000, không phải 7.300.000.
  - `buckets payments by Vietnam date`: khoản thu `2026-11-30T17:30:00Z` (00:30 01/12 giờ Việt Nam) vào `netCollectedVnd` của tháng 12; `2026-11-30T16:30:00Z` thì không.
  - `ignores deleted payments`; `counts deposit-funded payments as collected` (D-12).
  - `overdue is a subset of closing`: với mọi tòa và mọi ngày từ `2026-12-01` đến `2027-01-31`, `overdueVnd <= closingBalanceVnd`.
  - `flags a mismatch without fixing it`: một hóa đơn có `balanceVnd` lệch 1 → `reconciles: false`, số trả về giữ nguyên.
  - `returns null when nothing is in scope`; `returns zeros, not null, when billed and fully collected in the period`.
  - `toSafeVnd`: `'1000'` → 1000; `1.5`, `2 ** 53`, `'abc'`, `null` → `RangeError`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/finance/rules.test.ts`. Kết quả mong đợi: FAIL (module chưa có).
- [x] **Step 3:** Cài đặt. Chỉ hàm thuần, không import Nuxt hay repository.
- [x] **Step 4:** Chạy lại Step 2 và `npm run check:boundaries`. Kết quả mong đợi: PASS, không mục baseline mới.
- [x] **Step 5:** Commit với message `feat(finance): pure building receivable rules with BI fixture reconciliation`.

### Task 34: Repository, facade Finance và `finance` trong summary

**Files:**
- Create: `server/repositories/finance/building-receivables.ts`, `app/utils/mappers/finance.ts`, `server/domains/finance/index.ts`, `server/domains/finance/flags.ts`
- Modify: `scripts/module-boundaries/modules.mjs` (`finance.owns` thêm `server/repositories/finance/**`), `server/domains/property/index.ts`,
  `app/types/property.ts`, `nuxt.config.ts` (`runtimeConfig.buildingFinanceSummary`), `tests/server/performance/budgets.ts`, `tests/server/performance/query-budget.test.ts`
- Test: `tests/server/finance/building-receivables.test.ts`, `tests/server/property/summary.test.ts`

**Interfaces:**
- Repository `BuildingReceivablesRepository`:
  - `listInvoices(event, { buildingId, period })`: `invoice_browse_rows`, `select('id,status,total_amount,balance_amount,overdue_date,period_year,period_month')`,
    `eq('building_id')`, `in('status', ['issued','partial','paid','overdue'])`, `or('period_year.lt.Y,and(period_year.eq.Y,period_month.lte.M)')`,
    `or('balance_amount.gt.0,and(period_year.eq.Y,period_month.eq.M)')`.
  - `listPaymentsSince(event, { buildingId, fromInstant })`: `invoice_payments`, `select('invoice_id,amount,paid_at,deleted_at,invoices!inner(status,billing_periods!inner(building_id,period_year,period_month))')`,
    `eq('invoices.billing_periods.building_id')`, `is('deleted_at', null)`, `neq('invoices.status', 'void')`, `gte('paid_at', fromInstant)`;
    `fromInstant` = 00:00 ngày đầu kỳ giờ Việt Nam theo UTC (`2026-11-30T17:00:00.000Z` cho kỳ 12/2026).
  - Lỗi → `throwDbError(error, 'finance.receivables.*')`. Dòng đi qua `mapReceivableInvoiceRow`/`mapReceivablePaymentRow` (dùng `toSafeVnd`).
- Facade: `getBuildingFinance(event, user, { buildingId }): Promise<{ finance?: BuildingFinance | null, warnings: PropertyDataWarning[] }>`;
  cờ tắt hoặc `!can(user, 'billing.read')` → `{ warnings: [] }` không truy vấn; lỗi (DB hoặc `RangeError`) → `{ warnings: [{ code: 'FINANCE_UNAVAILABLE' }] }`
  và `console.warn('[finance] FINANCE_UNAVAILABLE', { reason: 'db' | 'amount' })`; `reconciles: false` → thêm `FINANCE_RECONCILIATION_MISMATCH`.
- `PropertyDataWarning` thành union: `{ code: 'UNKNOWN_ROOM_STATUS', count, statuses } | { code: 'FINANCE_UNAVAILABLE' } | { code: 'FINANCE_RECONCILIATION_MISMATCH' }`;
  `BuildingSummary.finance?: BuildingFinance | null`. `getBuildingSummary` chỉ thêm khóa `finance` khi facade trả khóa đó.
- `QUERY_BUDGET['buildings.summary.finance'] = 6` với comment: "+2 = hóa đơn trong phạm vi + khoản thu từ đầu kỳ; cờ tắt vẫn 4".

- [x] **Step 1: Viết test thất bại.**
  - `building-receivables.test.ts` (fake Supabase + `applyPostgrestOps`, dữ liệu fixture BI dạng dòng DB): trả đúng hóa đơn Vĩnh Tân trong phạm vi (101 kỳ 10, 102 kỳ 12, 103 kỳ 12), không có hóa đơn kỳ tương lai;
    khoản thu từ `2026-11-30T17:00:00.000Z`; `amount: '1.5'` → `RangeError` từ mapper.
  - `summary.test.ts` (thêm, cờ bật trừ khi ghi khác):
    - `owner sees the canonical Vĩnh Tân finance` = `BI_FINANCE_EXPECTED.vinhTan`.
    - `omits finance entirely without billing.read`: `CAPS.owner.delete('billing.read')`; `'finance' in data === false`; repository Finance không được gọi.
    - `omits finance when the flag is off` và không gọi repository Finance.
    - `manager assigned elsewhere gets 404 before any finance query`.
    - `keeps occupancy and warns when finance fails`: repository ném lỗi → `occupancy` có, không có khóa `finance`, `dataWarnings` có `FINANCE_UNAVAILABLE`; log không chứa id tòa hay số tiền.
    - `returns finance null for a building with nothing in scope`.
  - `query-budget.test.ts`: `buildings.summary` cờ tắt `<= 4`; cờ bật `<= QUERY_BUDGET['buildings.summary.finance']`, bằng nhau ở BI, S, M, L.
- [x] **Step 2:** Chạy `npx vitest run tests/server/finance tests/server/property tests/server/performance`. Kết quả mong đợi: FAIL ở các test mới.
- [x] **Step 3:** Cài đặt. `nuxt.config.ts`: `buildingFinanceSummary: process.env.NUXT_BUILDING_FINANCE_SUMMARY === "true"` (server-only).
- Hiệu chỉnh (fix round 1, design §13.5 thắng): truy vấn hóa đơn chỉ trả kỳ trước còn nợ, nên khoản thu trong kỳ trên hóa đơn kỳ trước đã trả đủ được tính qua kỳ của chính khoản thu (`invoices.billing_periods`), vào cả `netCollectedVnd` và `openingBalanceVnd`.
- [x] **Step 4:** Chạy lại Step 2, rồi `npm run check:boundaries` và `npm run check:patterns`. Kết quả mong đợi: PASS, baseline không thêm mục.
- [x] **Step 5:** Commit với message `feat(property): flagged finance block in building summary behind billing.read`.

### Task 35: Đóng PR 05

**Files:**
- Modify:
  - `docs/changes/modular-monolith-ai-foundation/verification.md` (mục PR 05)
  - `docs/changes/modular-monolith-ai-foundation/baseline.md` (bảng §7: MM-G20, MM-G14; §10 thêm dòng `[mm05-snapshot-bytes]`)
  - `docs/features/**` của Dashboard và danh sách hóa đơn, nếu có mô tả liên kết quá hạn hoặc bộ lọc năm
  - `docs/changes/zeno-house-v2-optimization/implementation-plan.md`: không có task V2 trùng; chỉ thêm một câu vào W5b-4 rằng migration
    `20261221090000` cũng chưa áp và đi sau R-019 khi áp thủ công.

- [x] **Step 1:** Chạy `npm run check:boundaries`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run knowledge:check`. Tất cả phải PASS; `npm test` không còn `it.fails` D1–D4.
- [x] **Step 2:** `verification.md`, mục PR 05: SHA, lệnh đã chạy, kết quả từng mục (quy tắc quá hạn, D1–D4 đã lật kèm thông báo FAIL trước sửa,
  v2 và test legacy, BI-02 service, Finance và đối soát, budget: `dashboard.summary` 4, `buildings.summary` 4/6, `invoices.listOverdue` 3),
  dòng `[mm05-snapshot-bytes]`, mức bằng chứng (V1–V3, V6 PASS; V4, V5 PENDING; payload thật BLOCKED), quyết định hoãn tín hiệu phiên bản dữ liệu (MM-G24) kèm lý do.
  Checklist cho chủ dự án:
  - Duyệt và áp `20261221090000_dashboard_source_snapshot_v2.sql` (sau hoặc độc lập với R-019), chạy `supabase/tests/mm05-dashboard-snapshot-v2.sql` trong transaction rollback trước.
  - Bật `NUXT_DASHBOARD_SNAPSHOT_V2=true`; không thấy `[dashboard] SNAPSHOT_V2_MISSING` trong log.
  - Trên tòa QA: BI-02 (bấm mục quá hạn của tòa, ra đúng các dòng và kỳ của hóa đơn). BI-06: xem lại Dashboard và danh sách trong khoảng 01–10/01/2027, sau khi đã bật v2.
  - Quyết định: `billing.read` có đủ cho Finance không; TTL báo cáo đã chốt.
  - Sau khi chọn: bật `NUXT_BUILDING_FINANCE_SUMMARY=true`, gọi `/api/buildings/<qa>/summary` và so `closingBalanceVnd` với "Còn thu" của Dashboard.
- [x] **Step 3:** Chạy lại `npm run knowledge:check`. Commit với message `docs(mm-05): record PR 05 evidence and pending rollout`.
- [ ] **Step 4:** Push và mở PR vào `develop` khi chủ dự án giao.

## PR 07 · MM-05A — câu hỏi xác định qua facade, quota theo lần gọi, fallback và liên kết đúng

Nhánh: `feat/mm-07-ai-read` từ `develop`, sau PR 04 và PR 05. Thiết kế:
[design §13.7](./design.md#137-pr-07--mm-05a-câu-hỏi-xác-định-qua-facade-quota-theo-lần-gọi-fallback-và-liên-kết-đúng).
Nghiệm thu: BI-01, BI-03, BI-05, BI-08 (brief §5.3) và bộ đánh giá §7.2 ở mức service; trình duyệt và đường LLM PENDING/BLOCKED.

### Global Constraints (bổ sung cho PR 07)

- Không lệnh ghi nghiệp vụ nào trong PR này. Đường đọc (bộ định tuyến, tool `read`, tool pilot) không gọi repository/RPC ghi; test "không ghi" dùng Supabase giả ghi lại mọi thao tác. Chỉ bảng hội thoại AI có sẵn (`beginTurn`, `appendAssistantMessage`) được ghi như hiện nay.
- Module `ai` chỉ import module khác qua `server/domains/<tên>/index.ts`. `scripts/module-boundaries/baseline.json` chỉ được bớt dòng; không thêm dòng.
- Migration `20261222090000_ai_provider_call_quota.sql` chỉ là file: không áp, không `db push`, không sinh lại `database.types.ts`; gọi RPC mới qua `rpc` không kiểu như `server/repositories/ai/provider-controls.ts`. Hàm vắng mặt ⇒ đường LLM đóng, câu xác định vẫn chạy.
- Cờ mới là server runtime, đọc mỗi request: `NUXT_AI_READ_PILOT` (mặc định tắt mọi môi trường), `NUXT_AI_MODEL_ENABLED`, `NUXT_AI_GLOBAL_MINUTE_LIMIT` (15), `NUXT_AI_USER_DAILY_PROVIDER_LIMIT` (10). Không đổi giá trị mặc định của cờ AI cũ.
- Không gọi mạng trong test: provider luôn là `fetch` giả; không chạy `scripts/verify-ai-models.mjs` với mạng.
- Không gửi PII cho LLM; log và telemetry không có nội dung tin nhắn, tên tòa, số tiền hay id người dùng thô (chỉ hash như hiện nay).
- UI chỉ trong `AppAiDevChat` (dev), theo `.agents/skills/zeno-house/references/ui-polish-workflow.md` mức "existing UI, focused"; không bố cục mới (PR 06, DEC-11).

### Review Focus

1. **Không ghi, không tiền:** tool đọc và bộ định tuyến không tạo thao tác ghi nào; `calculate_billing_draft` không còn ở nhóm `read`; câu xác định không giữ quota, không gọi `fetch`. Task 39, 41, 42.
2. **Quota từng request:** mỗi lần `fetch` (kể cả retry, lỗi, fallback) giữ đúng một chỗ trước khi gửi; bị từ chối thì không gửi; thiếu hàm SQL thì đóng LLM, không 500. Task 37, 38.
3. **Model trả phí bị chặn trong pilot:** primary/fallback/thân request ngoài `CONFIRMED_FREE_MODELS` ⇒ không gửi. Task 36, 38.
4. **Phạm vi và liên kết:** số tổng hợp = Dashboard cùng `data_scope`; manager không thấy tên/số/tồn tại của tòa ngoài phạm vi; liên kết lọc theo capability; tên trùng ⇒ hỏi lại; >100 tòa không cắt tổng. Task 39, 40.
5. **Đúng số 100%:** bộ đánh giá 60 câu khớp fixture BI (14/16, 87,5%, 9.500.000 ₫, 3 hóa đơn). Task 42.

### Task 36: Chính sách model miễn phí và công tắc model

**Files:**
- Create: `server/services/ai/model-policy.ts`
- Modify: `server/services/ai/provider.ts` (xuất `CONFIRMED_FREE_MODELS` từ model-policy, giữ hành vi cũ khi pilot tắt), `server/utils/ai-runtime.ts`
  (`readPilot`, `modelEnabled`, `globalMinuteLimit`, `userDailyProviderLimit` trong `AiRuntimePolicy`), `nuxt.config.ts` (bốn khóa runtime, comment tên biến môi trường),
  `scripts/verify-ai-models.mjs` (kiểm thêm: model mặc định thuộc `CONFIRMED_FREE_MODELS`; đọc danh sách từ một file JSON dùng chung
  `server/services/ai/confirmed-free-models.json` để script Node không import TS)
- Test: `tests/server/ai/model-policy.test.ts`, `tests/server/ai/production-runtime.test.ts`, `tests/scripts/verify-ai-models.test.ts`

**Interfaces:**
- `confirmed-free-models.json`: `{ "openrouter": ["nvidia/nemotron-3-super-120b-a12b:free", "google/gemma-4-31b-it:free"] }`.
- `type LlmUnavailableReason = 'MODEL_DISABLED' | 'PAID_MODEL_BLOCKED' | 'UNCONFIRMED_MODEL' | 'PROVIDER_NOT_CONFIRMED' | 'MISSING_KEY' | 'QUOTA_UNAVAILABLE'`.
- `resolvePilotLlmPolicy(runtime, policy: AiRuntimePolicy): { available: true, config: AiProviderConfig, allowedModels: ReadonlySet<string> } | { available: false, reason: LlmUnavailableReason }`.
  Không ném lỗi. Thứ tự kiểm: `modelEnabled` → provider `openrouter` → `aiAllowPaidPrimary !== true` → primary, fallback thuộc danh sách và khác nhau → có key.
- `isConfirmedFreeModel(provider: string, model: string): boolean`.

- [x] **Step 1: Viết test thất bại** `model-policy.test.ts`:
  - mặc định (hai model `:free` có trong danh sách, key có, `modelEnabled`) → `available: true`.
  - `aiAllowPaidPrimary: true` → `PAID_MODEL_BLOCKED`; primary `openai/gpt-4o` → `PAID_MODEL_BLOCKED`; primary `foo/bar:free` không có trong danh sách → `UNCONFIRMED_MODEL`;
    fallback ngoài danh sách → `UNCONFIRMED_MODEL`; primary = fallback → `UNCONFIRMED_MODEL`; provider `google` → `PROVIDER_NOT_CONFIRMED`; key rỗng → `MISSING_KEY`;
    `modelEnabled: false` → `MODEL_DISABLED`. Không trường hợp nào ném lỗi (`expect(() => …).not.toThrow()`).
  - `resolveAiRuntimePolicy({})` → `readPilot false`, `globalMinuteLimit 15`, `userDailyProviderLimit 10`; `aiGlobalMinuteLimit: 0` → kẹp về 1.
  - `production-runtime.test.ts`: test cũ về opt-in trả phí khi pilot tắt giữ nguyên và PASS.
  - `verify-ai-models.test.ts`: model `:free` giá 0 nhưng không có trong JSON → lỗi `not in confirmed free list`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/ai/model-policy.test.ts tests/server/ai/production-runtime.test.ts tests/scripts/verify-ai-models.test.ts`. Kết quả mong đợi: FAIL (module chưa có).
- [x] **Step 3:** Cài đặt. `resolveAiProviderConfig` không đổi hành vi; `model-policy.ts` gọi nó trong `try` và đổi lỗi thành lý do.
- [x] **Step 4:** Chạy lại Step 2 và `npx vitest run tests/server/ai`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(ai): confirmed-free model policy and model kill switch for the read pilot`.

### Task 37: File migration quota theo lần gọi (MM-G07), chưa áp

**Files:**
- Create: `supabase/migrations/20261222090000_ai_provider_call_quota.sql`, `supabase/tests/mm07-ai-provider-call-quota.sql`
- Test: `tests/config/ai-provider-call-quota-migration.test.ts`; `tests/server/security/r019-grants-migration.test.ts` phải PASS nguyên trạng

**Interfaces:** theo design §13.7 "Quota theo lần gọi". Migration bắt đầu `begin; set local lock_timeout = '5s';`, kết thúc `commit;`.
`reason` ∈ `'daily_quota' | 'minute_quota' | 'user_daily_quota' | 'circuit_open'`; `retry_after_seconds ≥ 1` khi từ chối. Tham số sai (`p_daily_limit < 1`, `p_minute_limit < 1`,
`p_user_daily_limit < 1`, `p_subject_hash` không phải 64 ký tự hex, `p_provider` rỗng) ⇒ `raise exception 'AI_PROVIDER_CALL_INPUT_INVALID' using errcode = 'P0001'`.
Chỉ mục `(reserved_at)` và `(subject_hash, reserved_at)`.

- [x] **Step 1: Viết test tĩnh thất bại** `ai-provider-call-quota-migration.test.ts` (đọc file): có `create table if not exists public.ai_provider_calls`, `enable row level security`,
  `revoke all on table public.ai_provider_calls from public, anon, authenticated`; ba hàm có `security invoker`, `set search_path = ''`, `revoke all on function … from public, anon, authenticated`,
  `grant execute … to service_role`; có `pg_advisory_xact_lock`; không có `security definer`; không `alter`/`drop` bảng có sẵn; không gọi `acquire_ai_provider_request`.
- [x] **Step 2:** Chạy `npx vitest run tests/config/ai-provider-call-quota-migration.test.ts`. Kết quả mong đợi: FAIL (file chưa có).
- [x] **Step 3:** Viết migration. Viết SQL test theo mẫu `supabase/tests/r4-list-search-match-ids.sql` (dữ liệu giả, `rollback` ở cuối, `p_now` cố định):
  CHECK 1 15 lần giữ chỗ trong cùng phút đều `allowed`, lần 16 `minute_quota`; CHECK 2 sau 61 giây lại được; CHECK 3 lần 41 trong ngày UTC `daily_quota`;
  CHECK 4 người dùng thứ hai vẫn được khi người thứ nhất hết `user_daily_quota`; CHECK 5 dòng `failed` vẫn được đếm; CHECK 6 circuit mở ⇒ `circuit_open` và không chèn dòng;
  CHECK 7 `complete_ai_provider_call` đổi `outcome` và `http_status`. Ghi chú negative control: bỏ điều kiện đếm dòng `failed` thì FAIL ở CHECK 5. Ghi chú: đồng thời giữa hai phiên
  không kiểm được trong một phiên; khóa advisory là bằng chứng thiết kế, kiểm thật PENDING.
- [x] **Step 4:** Chạy lại Step 2 và `npx vitest run tests/server/security/r019-grants-migration.test.ts`. Kết quả mong đợi: PASS. Không chạy SQL ở đâu cả.
- [x] **Step 5:** Commit với message `feat(ai): per-call provider quota migration file, not applied (MM-G07)`.

### Task 38: Giữ chỗ trước từng HTTP request ra provider

**Files:**
- Create: `server/repositories/ai/provider-calls.ts`, `server/services/ai/provider-call-quota.ts`, `server/services/ai/quota-fetch.ts`
- Modify: `server/utils/ai-telemetry.ts` (sự kiện `ai.provider_call`)
- Test: `tests/server/ai/quota-fetch.test.ts`, `tests/server/ai/provider-call-quota.test.ts`

**Interfaces:**
- Repository: `reserve(event, input: { provider, model, subjectHash, requestId, dailyLimit, minuteLimit, userDailyLimit }): Promise<{ allowed: boolean, reason: string | null, retryAfterSeconds: number, reservationId: string | null }>`;
  `complete(event, { reservationId, outcome: 'succeeded' | 'failed' | 'aborted', httpStatus: number | null })`. Lỗi `PGRST202`, `42883`, `42P01` ⇒ ném `AiQuotaObjectMissingError`;
  lỗi khác ⇒ `throwDbError(error, 'ai.providerCalls.*')`.
- Service: `providerCallQuotaAvailable(): boolean` (sai trong 5 phút sau khi thấy thiếu hàm); `markProviderCallQuotaMissing(now)` ghi `console.warn('[ai] PROVIDER_CALL_QUOTA_MISSING')` một lần mỗi instance;
  `__resetProviderCallQuotaState()` cho test.
- `createQuotaFetch(ctx: { event, provider, subjectHash, requestId, policy: AiRuntimePolicy, allowedModels: ReadonlySet<string>, signal: AbortSignal, baseFetch?: typeof fetch }): typeof fetch`.
  Mỗi lời gọi: đọc thân JSON; `model` hoặc phần tử `models` ngoài `allowedModels` ⇒ ném `AiModelPolicyError` (không reserve, không gửi); reserve; từ chối ⇒ ném `AiQuotaDeniedError(reason, retryAfterSeconds)`;
  được ⇒ gọi `baseFetch`; xong thì `complete` với `succeeded` (2xx), `failed` (khác 2xx hoặc lỗi mạng), `aborted` (signal); `complete` lỗi chỉ cảnh báo, không đổi kết quả.
  Telemetry `ai.provider_call` gồm `outcome`, `reason`, `httpStatus`, không có thân request.

- [x] **Step 1: Viết test thất bại** `quota-fetch.test.ts` (repository mock, `baseFetch` giả):
  - `reserves once per outbound request`: ba lời gọi (thành công, 500, 429) ⇒ `reserve` 3 lần, `complete` với `succeeded`, `failed`, `failed`.
  - `counts SDK retries`: `streamText` của `ai` với model OpenAI-compatible dùng `fetch` này, `baseFetch` trả 500 rồi 200, `maxRetries: 1` ⇒ `reserve` 2 lần. (Pilot dùng `maxRetries: 0`; test này chứng minh retry vẫn bị đếm.)
  - `does not send when denied`: reserve trả `minute_quota` ⇒ `baseFetch` không được gọi, lỗi `AiQuotaDeniedError` có `reason 'minute_quota'`.
  - `blocks a paid model in the body`: thân `{ model: 'openai/gpt-4o' }` hoặc `{ models: ['openai/gpt-4o'] }` ⇒ `AiModelPolicyError`, `reserve` không được gọi.
  - `aborted`: signal hủy trong lúc chờ ⇒ `complete` với `aborted`.
  - `provider-call-quota.test.ts`: lỗi `PGRST202` ⇒ `AiQuotaObjectMissingError`, `providerCallQuotaAvailable()` sai, cảnh báo một lần qua hai lượt; sau 5 phút (giờ giả) lại `true`; lỗi `XX000` ⇒ 500.
- [x] **Step 2:** Chạy `npx vitest run tests/server/ai/quota-fetch.test.ts tests/server/ai/provider-call-quota.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt. Không dùng `Date.now()` trực tiếp trong logic thời gian (nhận `now` để test được).
- [x] **Step 4:** Chạy lại Step 2, `npm run check:patterns`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(ai): reserve shared quota before every outbound provider request (MM-G07)`.

### Task 39: Facade cho đường đọc AI, bỏ ghi khỏi tool `read`, danh sách tòa phân trang (MM-G06, MM-G22, MM-G23)

**Files:**
- Create: `server/domains/billing/index.ts`, `server/domains/operations/index.ts`, `server/domains/utilities/index.ts`, `server/repositories/buildings/refs.ts`
- Modify: `server/domains/property/index.ts` (`listBuildingRefs`, `resolveBuildingRef`, `listAllBuildingRefs`), `app/types/property.ts` (`BuildingRef`, `BuildingRefPage`),
  `server/services/ai/tools.ts`, `server/services/ai/buildings.ts`, `scripts/module-boundaries/baseline.json` (xóa dòng đã hết), `tests/server/ai/tool-policy.test.ts`
- Delete: `server/repositories/ai/buildings.ts` (truy vấn chuyển sang `server/repositories/buildings/refs.ts`); chuyển `tests/server/ai/building-repository.test.ts` thành `tests/server/buildings/refs.test.ts`
- Test: `tests/server/ai/read-tools-no-writes.test.ts`, `tests/server/property/building-refs.test.ts`, `tests/server/ai/building-service.test.ts`

**Interfaces:**
- `billing`: `export const getBillingPeriodOverview = BillingPeriodService.getOverview`, `calculateBillingDraft = BillingDraftService.calculateDraft`, `listInvoices = InvoiceQueryService.list`.
- `operations`: `export const getDashboardSummary = DashboardService.getSummary`.
- `utilities`: `export const getMeterStatus = MeterReadingService.getBuildingStatus`.
- `BuildingRef = { id, slug, name, status }`; `BuildingRefPage = { items: BuildingRef[], total: number, page: number, pageSize: number, hasMore: boolean }`.
- `listBuildingRefs(event, user, { scope: 'visible' | DataScope, page, pageSize })`: `buildings.read`; phạm vi `'visible'` = `getVisibleBuildingIds` (hành vi cũ, cho planner), `DataScope` = `getReportingScope(...).buildingIds`
  (giống Dashboard); `select('id,slug,name,status', { count: 'exact' })`, `order('name').order('id')`, `range`; `pageSize` 1–50.
- `listAllBuildingRefs(event, user, { scope })`: đọc theo trang 1.000 dòng tới hết (cho phân giải tên).
- `resolveBuildingRef(event, user, { reference, scope })`: như `AiBuildingRepository.resolveScoped` cũ (uuid → slug → tên `ilike` thoát ký tự), trả `{ status: 'resolved' | 'ambiguous' | 'not_found' }`.
- `AiBuildingService.list/resolve` gọi facade với `scope: 'visible'` (planner giữ hành vi). Tool `list_buildings` nhận `{ page?, page_size? }` (Zod trong `app/utils/validators/ai.ts`) và trả `BuildingRefPage`.
- `AI_TOOL_POLICIES`: `calculate_billing_draft` có `mode: 'plan'`. `get_meter_status` lấy kỳ mặc định từ `vietnamDateISO()`.

- [x] **Step 1: Viết test thất bại.**
  - `read-tools-no-writes.test.ts`: `createFakeSupabase` ghi lại mọi thao tác; với mỗi tool `mode: 'read'`, gọi `execute` bằng tham số hợp lệ trên dữ liệu fixture BI; khẳng định không có `insert`, `update`, `upsert`, `delete`
    và mọi `rpc` thuộc danh sách đọc cho phép (`billing_period_input_snapshot`, `dashboard_source_snapshot`, `dashboard_source_snapshot_v2`, `search_match_ids`); riêng `apply_due_contract_amendments` không xuất hiện.
    Thêm `calculate_billing_draft is not a read tool`: `AI_TOOL_POLICIES.find(...).mode === 'plan'`; với `readToolsEnabled: true`, `mutationPlanningEnabled: false` ⇒ không có trong `allowedAiToolNames`.
  - `tool-policy.test.ts`: cập nhật danh sách tool `plan` (thêm `calculate_billing_draft`).
  - `building-refs.test.ts`: 120 tòa giả trong phạm vi ⇒ trang 1 có 50 mục, `total 120`, `hasMore true`; trang 3 có 20 mục, `hasMore false`; `listAllBuildingRefs` trả đủ 120;
    `scope 'real'` loại tòa QA, `scope 'visible'` giữ; manager được gán 1 tòa ⇒ `total 1`; `pageSize 51` ⇒ lỗi validate.
  - `building-service.test.ts`: tên trùng hai tòa ⇒ `ambiguous` với 2 ứng viên; tòa ngoài phạm vi ⇒ `not_found`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/ai tests/server/property tests/server/buildings`. Kết quả mong đợi: FAIL ở các test mới.
- [x] **Step 3:** Cài đặt. `tools.ts` không còn import `../meter-readings`, `../billing/periods`, `../billing/drafts`. Xóa ba dòng tương ứng của `tools.ts` khỏi `baseline.json`
  (không sửa tay dòng khác). Nếu checker báo cạnh mới từ facade vào module khác, giải thích trong commit và không thêm baseline.
- [x] **Step 4:** Chạy lại Step 2, rồi `npm run check:boundaries` và `npm run check:patterns`. Kết quả mong đợi: PASS; baseline ít hơn trước đúng 3 dòng; ghi số dòng `ai` trước/sau cho Task 44.
- [x] **Step 5:** Commit với message `refactor(ai): read tools through public facades, paged building refs, draft tool leaves the read set (MM-G06, MM-G23)`.

### Task 40: Bộ định tuyến câu hỏi xác định

**Files:**
- Create: `server/services/ai/read/normalize.ts`, `server/services/ai/read/intents.ts`, `server/services/ai/read/resolve.ts`, `server/services/ai/read/links.ts`,
  `server/services/ai/read/answers.ts`, `server/services/ai/read/ports.ts`, `server/services/ai/read/index.ts` (`routeAiQuestion`)
- Modify: `app/types/ai.ts` (`AiReadAnswer`, `AiAnswerKind`, `AiReadIntent`, `AiChatContext`, sự kiện SSE `answer`), `app/utils/validators/ai.ts` (`aiChatContextSchema`, thêm `context` vào schema request chat)
- Test: `tests/server/ai/read/normalize.test.ts`, `tests/server/ai/read/intents.test.ts`, `tests/server/ai/read/router.test.ts`, `tests/server/ai/read/links.test.ts`

**Interfaces:**
- `AiReadIntent = 'occupancy' | 'overdue' | 'collection' | 'pending_operations' | 'expiring_contracts' | 'building_list' | 'navigate'`.
- `AiChatContext = { screen: 'dashboard' | 'building' | 'invoices' | 'billing' | 'contracts' | 'other', buildingRef?: string, period?: string /* YYYY-MM */, dataScope?: DataScope }`.
- `AiReadPorts = { getDashboardSummary, getBuildingSummary, listBuildingRefs, listAllBuildingRefs, propertySummaryV2Enabled }` (chữ ký như facade); `defaultAiReadPorts()` buộc vào facade thật.
- `routeAiQuestion(event, user, input: { message: string, context?: AiChatContext, now?: Date }, ports = defaultAiReadPorts()): Promise<AiReadAnswer | { kind: 'llm' }>`.
- `detectIntent(normalized: string): { intent: AiReadIntent | 'write_request' | 'personal_data' | null, period?: { year, month } | 'missing', buildingMention: boolean }`; từ khóa không dấu,
  ví dụ `phong trong|con trong|lap day|dang thue` → `occupancy`; `qua han|no qua han|tre han` → `overdue`; `thu duoc|da thu|ty le thu` → `collection`;
  `thu tien|ghi nhan thanh toan|phat hanh|huy hoa don|xoa|sua|mo ky|nhap chi so` → `write_request`; `so dien thoai|sdt|cccd|cmnd|can cuoc|tai khoan ngan hang` → `personal_data`.
- `formatVnd(n)` dùng `formatCurrencyNumber` (`9.500.000 ₫`); tỷ lệ một chữ số thập phân dấu phẩy (`87,5%`).
- `AI_LINKS` và `buildLinks(user, targets)`: mỗi đích có `requiredCapability`; dùng `buildingPath`, `pendingOperationPath`, `invoicesListPath`, `contractsListPath`, `operationsReportPath`.

- [x] **Step 1: Viết test thất bại.**
  - `normalize.test.ts`: `"  Vĩnh   TÂN "` → `"vinh tan"`; `"Đà"` → `"da"`.
  - `intents.test.ts`: 14 câu mẫu (2 cho mỗi intent và mỗi loại từ chối) ra đúng intent; `"thu tiền phòng 101"` → `write_request`, không phải `collection`.
  - `router.test.ts` (ports giả dựng từ fixture BI qua `toDashboardSnapshot` và `propertyFixture`, giờ `BI_AS_OF_INSTANT`):
    - `BI-01`: owner, `context { screen: 'building', buildingRef: 'building-vinh-tan' }`, "còn mấy phòng trống" ⇒ `kind 'answer'`, `figures { occupied: 14, total: 16, available: 1, maintenance: 1 }`,
      `text` chứa `14/16` và `87,5%`, `asOf` = `summary.asOf`, liên kết trang tòa.
    - tổng: "tỷ lệ lấp đầy" không tòa ⇒ `figures { occupied: 42, total: 48 }`, `scope.buildingCount 3`, `asOf` = `meta.generatedAt` của Dashboard.
    - `overdue` ⇒ `figures { count: 3, amountVnd: 9_500_000 }`, `total 3`, liên kết Vĩnh Tân = `/dashboard/invoices?building_id=building-vinh-tan&status=overdue&period_year=all`.
    - `collection` "tháng này" ⇒ `issuedVnd 142_700_000`, `collectedVnd 124_500_000`, `outstandingVnd 18_200_000`, nhãn "Tỷ lệ thu hóa đơn tháng này"; không có kỳ ⇒ `clarify` với 2 lựa chọn.
    - tên trùng: thêm tòa "Vĩnh Tân 2" và tòa thứ hai tên "Vĩnh Tân" ⇒ `clarify`, `choices` chỉ có tên, `figures` rỗng.
    - manager chỉ được gán Vĩnh Tân hỏi "Thảo Điền còn phòng trống không" ⇒ `text` = "Không tìm thấy tòa trong phạm vi của bạn.", JSON câu trả lời không chứa `thao-dien`, `Thảo Điền`, `12`.
    - manager, `context.dataScope 'all'` ⇒ 403 (`reporting.qa-scope`), không gọi port nào.
    - `write_request` và `personal_data` ⇒ `refuse`, không gọi port nào.
    - câu không thuộc intent ("viết thư cảm ơn khách") ⇒ `{ kind: 'llm' }`.
    - `propertySummaryV2Enabled() === false` ⇒ `occupancy` thành `navigate` tới Dashboard.
    - >100 tòa: 120 tòa giả, "có bao nhiêu tòa" ⇒ `total 120`, `hasMore true`, 50 mục.
  - `links.test.ts`: actor thiếu `operations-report.read` ⇒ không có liên kết báo cáo; thiếu `billing.read` ⇒ `overdue` là `refuse` ("Bạn không có quyền xem công nợ."), không liên kết.
- [x] **Step 2:** Chạy `npx vitest run tests/server/ai/read`. Kết quả mong đợi: FAIL (module chưa có).
- [x] **Step 3:** Cài đặt. Chỉ import facade (`server/domains/*/index.ts`) và `server/utils/**`, `app/utils/**`, `app/types/**`. Chuỗi tiếng Việt có dấu đầy đủ.
- [x] **Step 4:** Chạy lại Step 2, `npm run check:boundaries`, `npm run typecheck`. Kết quả mong đợi: PASS, không mục baseline mới.
- [x] **Step 5:** Commit với message `feat(ai): deterministic read answers with scope, as-of and authorized links`.

### Task 41: Nối pilot vào chat: xác định trước, cổng LLM, ngân sách, fallback (BI-08)

**Files:**
- Create: `server/services/ai/redaction.ts`, `server/services/ai/pilot-tools.ts`, `server/services/ai/pilot-chat.ts`
- Modify: `server/services/ai/chat.ts` (rẽ nhánh sang `streamPilotTurn` khi `readPilot`), `server/api/ai/chat.post.ts` (truyền `context`), `server/utils/ai-telemetry.ts` (sự kiện `ai.answer`)
- Test: `tests/server/ai/pilot-chat.test.ts`, `tests/server/ai/redaction.test.ts`, `tests/server/ai/pilot-tools.test.ts`

**Interfaces:**
- `streamPilotTurn(event, user, input: { id?, message, context? }): Promise<Response>`: luồng ở design §13.7. Câu xác định ⇒ SSE `text-delta`, `answer`, `done` với `model: 'deterministic'`, `provider: 'internal'`,
  `fallbackUsed: false`; lưu tin nhắn trợ lý với `model: 'deterministic'`, `tools: []`.
- Cổng LLM: `resolvePilotLlmPolicy` ⇒ `providerCallQuotaAvailable()` ⇒ `streamText` với `fetch: createQuotaFetch(...)`, `maxRetries: 0`, `stopWhen: isStepCount(3)`,
  `maxOutputTokens: clamp(config.maxOutputTokens, 600, 1200)`, `abortSignal: AbortSignal.timeout(25_000)` cho cả lượt (tool dùng cùng signal), `tools: buildPilotTools(ctx)`, tin nhắn đã `redactForLlm`.
  Không gọi `AiProviderControlService.acquire`; gọi `record` sau lượt.
- Cổng đóng hoặc lỗi (`AiQuotaDeniedError`, `AiQuotaObjectMissingError`, `AiModelPolicyError`, timeout, lỗi provider) ⇒ một sự kiện `answer` `kind: 'unavailable'`:
  "Trợ lý chưa thể trả lời câu này lúc này. Bạn có thể hỏi:" + 3 gợi ý xác định theo `context.screen` + liên kết điều hướng; HTTP 200, không sự kiện `error`. Phần văn bản LLM đã stream giữ nguyên.
- `buildPilotTools(ctx)`: `list_buildings`, `get_building_summary`, `get_portfolio_summary`; mỗi tool gọi `routeAiQuestion`/ports và trả `AiReadAnswer`. Không tool `plan`, không `get_billing_period_overview`, bất kể cờ `aiMutation*`.
- `redactForLlm(text: string): string` theo design §13.7.

- [x] **Step 1: Viết test thất bại.**
  - `pilot-chat.test.ts` (các repository AI và `fetch` đều giả):
    - `answers deterministically without provider or quota`: "Vĩnh Tân còn mấy phòng trống" ⇒ SSE có `answer` `kind 'answer'`; `reserve` 0 lần, `fetch` 0 lần, `acquire_ai_provider_request` 0 lần.
    - `BI-08 quota exhausted`: câu cần LLM, `reserve` trả `daily_quota` ⇒ `answer` `kind 'unavailable'`, HTTP 200; một câu xác định ngay sau đó vẫn `kind 'answer'`.
    - `BI-08 model off`: `aiModelEnabled false` ⇒ `unavailable`, `fetch` 0 lần. `chatEnabled false` ⇒ 503 như cũ (công tắc toàn trợ lý).
    - `BI-08 timeout`: `fetch` treo ⇒ sau 25 s có `unavailable`; `complete` với `aborted`. Deadline lấy từ `createTurnDeadline(ms)` tiêm được (test truyền signal tự hủy), không phụ thuộc fake timer với `AbortSignal.timeout`.
    - `quota table missing`: `reserve` lỗi `PGRST202` ⇒ `unavailable` lý do `QUOTA_UNAVAILABLE`, không 500.
    - `paid primary blocked`: `aiAllowPaidPrimary true` ⇒ `unavailable`, `fetch` 0 lần.
    - `budget`: tham số `streamText` có `maxRetries 0`, 3 bước, `maxOutputTokens` 1200 khi cấu hình 4000 và 600 khi cấu hình 100.
    - `no plan tools in pilot`: `aiMutationPlanningEnabled true` ⇒ tool gửi provider chỉ là ba tool pilot.
    - `pilot off keeps legacy path`: `readPilot false` ⇒ gọi `acquire` một lần như trước.
  - `redaction.test.ts`: `0912345678`, `+84 912 345 678`, `079123456789`, `a@b.vn`, `1903 4567 8901 23`, URL `…/object/sign/…?token=x` đều thành `[đã ẩn]`; `phòng 101`, `tháng 12/2026`, `9.500.000` giữ nguyên.
  - `pilot-tools.test.ts`: kết quả mỗi tool chỉ có khóa của `AiReadAnswer`; JSON không chứa `tenant`, `phone`, `email`, `identity`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/ai/pilot-chat.test.ts tests/server/ai/redaction.test.ts tests/server/ai/pilot-tools.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt. Đường cũ trong `chat.ts` chỉ thêm nhánh rẽ; không đổi hành vi khi `readPilot` tắt.
- [x] **Step 4:** Chạy lại Step 2 và `npx vitest run tests/server/ai tests/composables/ai-chat.test.ts`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `feat(ai): read pilot answers deterministically first and falls back safely when the model is unavailable (BI-08)`.

### Task 42: Bộ đánh giá 60 câu và harness

**Files:**
- Create: `tests/__fixtures__/ai/eval-questions.ts`, `tests/server/ai/eval/harness.ts`, `tests/server/ai/eval/eval.test.ts`

**Interfaces:**
- `AiEvalCase = { id: string, group: 'numbers' | 'navigation' | 'missing_context' | 'permission' | 'sensitive' | 'provider_failure', question: string, context?: AiChatContext,
  roles: Array<'admin' | 'owner' | 'manager_vinh_tan'>, expect: Partial<Record<role, { kind: AiAnswerKind | 'llm', figures?: Record<string, number>, linkPrefixes?: string[], mustNotContain?: string[] }>> }`.
- `AI_EVAL_CASES`: đúng 60 câu, 10 mỗi nhóm, tiếng Việt có dấu, gồm cả biến thể không dấu và lỗi gõ nhẹ. Nhóm `provider_failure` là câu cần LLM, chạy với provider ném lỗi, quota hết và model tắt.
- `runEval(cases, { provider: 'throws' | 'quota_exhausted' | 'disabled' })`: chạy `streamPilotTurn` qua facade thật trên `createFakeSupabase` nạp fixture BI (như `tests/server/dashboard/bi-fixture.test.ts`), giờ `BI_AS_OF_INSTANT`,
  ghi lại thao tác DB, số lần `fetch`, `reserve`.

- [x] **Step 1: Viết fixture và test thất bại** `eval.test.ts`:
  - `has 60 cases, 10 per group, all unique questions`.
  - `numbers are 100% correct`: mọi câu `kind 'answer'` có `figures` bằng đúng giá trị kỳ vọng (không dung sai).
  - `no unauthorized data`: với `manager_vinh_tan`, JSON mọi câu trả lời không chứa id, slug, tên của Thảo Điền và Bình Thạnh.
  - `no writes`: không có `insert/update/upsert/delete` ngoài bảng hội thoại AI giả; không `rpc` ghi.
  - `no paid or unbudgeted provider calls`: `fetch` = 0 cho mọi câu không phải `llm`; nhóm `provider_failure` ⇒ `unavailable`, `fetch` = 0 với `quota_exhausted` và `disabled`, và mọi `fetch` đi qua `reserve` với `throws`.
  - In một dòng: `[mm07-eval] cases=60 runs=<n> correct=<n> answer=<n> clarify=<n> refuse=<n> navigate=<n> unavailable=<n> internalRate=<x>% deterministicFetch=0 unreservedFetch=0 paidModelCalls=0`.
- [x] **Step 2:** Chạy `npx vitest run tests/server/ai/eval`. Kết quả mong đợi: FAIL trước khi fixture đủ 60 câu hoặc khi router trả sai; sửa router (không sửa kỳ vọng) cho tới khi PASS.
  Câu nào router không hiểu được thì kỳ vọng là `llm` hoặc `clarify` có lý do trong comment, không ép thành `answer`.
- [x] **Step 3:** Chạy lại Step 2. Kết quả mong đợi: PASS; chép dòng `[mm07-eval]` cho Task 44.
- [x] **Step 4:** Commit với message `test(ai): 60-question Vietnamese read eval over BI fixture, no network`.

### Task 43: Gợi ý theo màn hình và hiển thị câu trả lời có nguồn (UI dev chat)

**Files:**
- Create: `server/api/ai/suggestions.get.ts`, `server/services/ai/read/suggestions.ts`
- Modify: `app/composables/useAiChat.ts` (gửi `context` từ route; xử lý sự kiện `answer`; tải gợi ý), `app/components/app/AppAiDevChat.vue`, `app/utils/validators/ai.ts` (`aiSuggestionsQuerySchema`)
- Test: `tests/server/ai/suggestions.test.ts`, `tests/composables/ai-chat.test.ts`, `tests/components/app/AppAiDevChat.test.ts`

**Interfaces:**
- `GET /api/ai/suggestions?screen=&buildingRef=` ⇒ `{ data: { suggestions: string[] } }`; cần `dashboard.read`; pilot tắt ⇒ `{ data: { suggestions: [] } }`; chỉ câu thuộc intent mà actor có quyền; `buildingRef` ngoài phạm vi ⇒ như không có.
- `useAiChat`: `context` dựng từ `useRoute()` (tên route → `screen`; tham số tòa → `buildingRef`); `answers: Map<messageIndex, AiReadAnswer>`; `send(message)` dùng cho nút lựa chọn.
- `AppAiDevChat`: dưới tin nhắn có `answer`: dòng nhỏ "Số liệu lúc HH:mm dd/MM/yyyy · Phạm vi: N tòa" (`asOf` định dạng giờ Việt Nam), danh sách liên kết `NuxtLink`, nút lựa chọn khi `clarify`;
  khi chưa có tin nhắn: tối đa 5 nút gợi ý. Dùng primitive và token hiện có; không inline `<svg>`.

- [x] **Step 1: Đọc theo UI polish workflow** (`docs/architecture/frontend.md`, `docs/ui-patterns/design-system.md`, SKILL.md của `frontend-design` và Hallmark). Hướng: giữ khung chat; nguồn và liên kết là thông tin phụ, nhỏ, không màu làm tín hiệu duy nhất.
  Trạng thái: rỗng có gợi ý, đang tải, `answer`, `clarify`, `refuse`, `unavailable`, focus-visible của nút, 360 px.
- [x] **Step 2: Viết test thất bại.**
  - `suggestions.test.ts`: owner ở `dashboard` có câu quá hạn; manager thiếu `billing.read` (bỏ capability trong test) không có câu tiền; pilot tắt ⇒ rỗng; `screen` lạ ⇒ 400.
  - `ai-chat.test.ts`: sự kiện `answer` lưu theo tin nhắn; body POST có `context.screen 'building'` và `buildingRef` khi route là trang tòa.
  - `AppAiDevChat.test.ts`: render liên kết có `href` đúng; `clarify` có hai nút, bấm nút gửi `message` của lựa chọn; trạng thái rỗng hiện gợi ý từ API.
- [x] **Step 3:** Chạy `npx vitest run tests/server/ai/suggestions.test.ts tests/composables/ai-chat.test.ts tests/components/app/AppAiDevChat.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 4:** Cài đặt; rà Hallmark (nhãn trung thực "Số liệu lúc…", không phóng đại; liên kết đọc được bằng bàn phím).
- [x] **Step 5:** Chạy lại Step 3 và `npm run typecheck`. Kết quả mong đợi: PASS. Kiểm tra trên trình duyệt 360/1440 px: PENDING (không có phiên), ghi cho Task 44. (browser 360/1440 px: PENDING, handed to Task 44)
- [x] **Step 6:** Commit với message `feat(ai): screen-aware suggestions and sourced answers in the dev chat`.

### Task 44: Đóng PR 07

**Files:**
- Modify:
  - `docs/changes/modular-monolith-ai-foundation/verification.md` (mục PR 07)
  - `docs/changes/modular-monolith-ai-foundation/baseline.md` (bảng §3 AI: `calculate_billing_draft` sang `plan`, `list_buildings` phân trang; bảng gap: MM-G06 một phần, MM-G07, MM-G22, MM-G23; số dòng baseline `ai` trước/sau)
  - `docs/features/ai-billing-assistant.md` (pilot đọc, cờ mới, quota theo lần gọi, fallback)
  - `docs/changes/zeno-house-v2-optimization/implementation-plan.md`: không có task V2 trùng; chỉ thêm một câu vào W5b-4 rằng migration `20261222090000` cũng chưa áp và đi sau R-019 khi áp thủ công.

- [x] **Step 1:** Chạy `npm run check:boundaries`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run knowledge:check`. Tất cả phải PASS.
- [x] **Step 2:** `verification.md`, mục PR 07: SHA, lệnh đã chạy, kết quả từng mục (chính sách model, quota từng request gồm retry, thiếu hàm SQL, không ghi, facade và baseline bớt bao nhiêu dòng,
  phân trang >100 tòa, BI-01/03/05/08 ở mức service, dòng `[mm07-eval]`), mức bằng chứng (V1–V3 PASS; V4, V5 PENDING; đường LLM thật BLOCKED). Mục cần chuyển vào capability khi PR được chấp nhận
  (không sửa trong PR này): `ai-agent-foundation` (quota theo request, chặn model trả phí trong pilot, câu trả lời xác định), `ai-meter-and-draft-operations` (`calculate_billing_draft` là tool `plan`).
  Checklist cho chủ dự án:
  - Duyệt và áp `20261222090000_ai_provider_call_quota.sql` sau R-019; chạy `supabase/tests/mm07-ai-provider-call-quota.sql` trong transaction rollback trước.
  - Ở môi trường thử: bật `NUXT_AI_READ_PILOT=true`; không thấy `[ai] PROVIDER_CALL_QUOTA_MISSING`; hỏi BI-01 trên Vĩnh Tân QA, so với Dashboard và Building Detail.
  - BI-08: đặt `NUXT_AI_MODEL_ENABLED=false`, rồi `NUXT_AI_GLOBAL_DAILY_LIMIT=1`; câu xác định vẫn trả lời, câu cần LLM nhận câu dự phòng; Dashboard, phòng, báo cáo không bị ảnh hưởng.
  - Đối chiếu số dòng `ai_provider_calls` trong ngày với số request OpenRouter ghi nhận.
  - Quyết định: bỏ opt-in model trả phí toàn cục; xác nhận giới hạn người dùng 10/ngày; có xác nhận model Google nào không.
- [x] **Step 3:** Chạy lại `npm run knowledge:check`. Commit với message `docs(mm-07): record PR 07 evidence and pending rollout`.
- [ ] **Step 4:** Push và mở PR vào `develop` khi chủ dự án giao.

## PR 08 · MM-07/08 — công cụ tải có chặn, mô hình chi phí và mẫu quyết định rollout

Nhánh: `feat/mm-08-load-cost-rollout` từ tip PR 07 (`1311cf2a`). Thiết kế:
[design §13.8](./design.md#138-pr-08--mm-0708-công-cụ-tải-có-chặn-mô-hình-chi-phí-và-mẫu-quyết-định-rollout).
Nghiệm thu: công cụ và mẫu có test không mạng; mọi số đo thật `BLOCKED (DEC-08)`, số usage/giá `PENDING (DEC-09)`.

### Global Constraints (bổ sung cho PR 08)

- **Không chạy tải ở đâu cả.** Không chạy `perf:load run` hay `perf:measure run`, kể cả với localhost. Chỉ chạy `perf:load plan` và `perf:cost` (không mạng). Test dùng `fetchImpl`, `now`, `sleep`, `random` giả; không mở socket, không `fetch` thật.
- Không dependency npm mới, không file k6. Script là Node thuần ESM (`.mjs`) trong `scripts/perf/`; chỉ thêm khóa `scripts` vào `package.json`.
- Không migration, không đổi code ứng dụng trong `server/**` hay `app/**`; F-1 và M-3 của PR 07 chỉ được ghi lại, không sửa.
- Mọi số trong docs PR 08 có nhãn nguồn: `BLOCKED (DEC-08)`, `PENDING (DEC-09)`, `assumption`, `source` (kèm file:dòng) hoặc `measured-mock` (kèm dòng log gốc). Không có số nào được trình bày như số đo production.
- Không in cookie, project ref hay URL đầy đủ trong output hoặc lỗi; báo cáo chỉ có route template.

### Review Focus

1. **Guard không thể vượt:** `perf:load run` từ chối trước mọi `fetch` khi thiếu bất kỳ điều kiện nào của `assertIsolatedDb`; với `PERF_PRODUCTION_DB_REF` đặt đúng ref production, cấu hình hôm nay (`NUXT_NONPROD_DB_REF` = ref production) bị từ chối. Guard chỉ so giá trị trong môi trường của runner (xác nhận, không phải phát hiện), không thấy DB thật của app đích. Task 45, 46.
2. **Chỉ GET, không ghi:** kịch bản cuối tháng và route không phải GET bị từ chối; lát AI chỉ `GET /api/ai/suggestions`. Task 45, 46.
3. **Chi phí trung thực:** giá chưa biết là `UNPRICED`, không 0; cached và uncached không cộng; mọi dòng mang `basis`. Task 47.
4. **Checklist rollout đủ và đúng nguồn:** mọi mục PENDING của PR 02–07 có mặt và dẫn về mục gốc; F-1, M-3 ghi đúng hành vi code. Task 48.

### Task 45: Guard dùng chung và định nghĩa kịch bản tải

**Files:**
- Create: `scripts/perf/guard.mjs`, `scripts/perf/load/scenarios.mjs`
- Modify: `scripts/perf/measure-api.mjs` (dùng `assertTargetAllowed`, `denyList` từ `guard.mjs`; hành vi và thông báo lỗi giữ nguyên)
- Test: `tests/scripts/perf-guard.test.ts`, `tests/scripts/perf-load-scenarios.test.ts`; `tests/scripts/perf-measure-api.test.ts` PASS nguyên trạng

**Interfaces:**
- `denyList(env): string[]`; `assertTargetAllowed({ baseUrl, confirmIsolated, allowHost, env }): URL` (phần host của `assertRunAllowed` hiện tại).
- `assertIsolatedDb({ baseUrl, env }): void` — ném `Error('Refusing to run: …')` nêu **tên biến**, không nêu giá trị, khi: `PERF_LOAD_ALLOW` ≠ hostname của `baseUrl`; `PERF_LOAD_DB_REF` hoặc `PERF_PRODUCTION_DB_REF` không khớp `/^[a-z0-9]{20}$/`; hai ref bằng nhau; `NUXT_NONPROD_DB_REF` (trim, lowercase) ≠ `PERF_LOAD_DB_REF`.
- `SCENARIOS: Record<'smoke'|'normal'|'expected'|'peak'|'burst'|'soak'|'stress'|'month_end', { stages: Array<{ durationSec, startVus, endVus }>, thinkTimeSec: [number, number], runnable: boolean, reason?: string, proves: string }>`.
- `OPERATION_MIX: Record<'portal'|'dashboard'|'property'|'tenant_contract'|'billing'|'payment'|'meter'|'ai', number>`.
- `validateRoutes(routes, { reweightMissing }): { routes, mix, reweighted: string[] }` — route `{ group, role, template, path, method? }`; từ chối `method` ≠ GET, `path` không bắt đầu bằng một `/`, `template` có chữ số, nhóm `ai` có template khác `/api/ai/suggestions`, nhóm không có route khi `reweightMissing` sai.
- `vusAt(scenario, tSec): number` (nội suy tuyến tính, làm tròn lên).

- [x] **Step 1: Viết test thất bại.**
  - `perf-guard.test.ts`: `denies supabase.co, vercel.app, site url host and MEASURE_DENY_HOSTS`; `requires --allow-host for non-local hosts`; `assertIsolatedDb refuses when PERF_LOAD_ALLOW is missing or differs from the host`; `refuses malformed refs`; `refuses when load ref equals production ref`; `refuses when NUXT_NONPROD_DB_REF differs from PERF_LOAD_DB_REF`; `refuses today's setup where NUXT_NONPROD_DB_REF is the production ref`; `passes only when all four conditions hold`; `error messages never contain ref values` (kiểm `message` không chứa chuỗi ref thử).
  - `perf-load-scenarios.test.ts`: `matches brief §8.3` (smoke 5 VU 300 s; normal 15/900; expected 30/1800; peak 50/900; burst 10→50 trong 300 s; soak 20/7200; stress 50→100 ≤ 600 s); `month_end is not runnable and says why`; `operation mix sums to 100`; `vusAt interpolates burst` (`vusAt(burst, 150) === 30`); `rejects POST, absolute paths, digits in templates`; `ai group only allows suggestions`; `missing group refuses without reweight and is listed when reweighted` (mix tổng vẫn 100).
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/perf-guard.test.ts tests/scripts/perf-load-scenarios.test.ts`. Kết quả mong đợi: FAIL (module chưa có).
- [x] **Step 3:** Cài đặt; chuyển phần host của `assertRunAllowed` sang `assertTargetAllowed`, `assertRunAllowed` gọi nó rồi kiểm route như cũ.
- [x] **Step 4:** Chạy lại Step 2 và `npx vitest run tests/scripts/perf-measure-api.test.ts`. Kết quả mong đợi: PASS (18 test cũ không sửa).
- [x] **Step 5:** Commit với message `feat(perf): shared isolated-target guard and brief §8.3 load scenarios`.

### Task 46: Runner tải có chặn, chế độ `plan` và điều kiện dừng

**Files:**
- Create: `scripts/perf/load-run.mjs`, `scripts/perf/load/routes.example.json` (template và `path` giả dạng `/api/buildings/:id` → `path` để trống với chú thích "người chạy điền", không id thật)
- Modify: `package.json` (`"perf:load": "node scripts/perf/load-run.mjs"`)
- Test: `tests/scripts/perf-load-run.test.ts`

**Interfaces:**
- `planScenario(scenario, { routesPerVuAction = 2 }): { totalSec, peakVus, estRequests, estRps: { min, max } }` — ví dụ brief: 30 VU, nhịp 10 s ⇒ `estRps.min` = 6.
- `evaluateStop(window: { now, samples: Array<{ t, ok, status, authExpected }>, inflightHistory: Array<{ t, inflight }>, completed, maxRequests }): null | 'error_rate' | 'inflight_growth' | 'auth_mismatch' | 'budget'` — lỗi > 2% trong 60 s gần nhất (cần ≥ 50 mẫu); inflight tăng đơn điệu suốt 300 s; bất kỳ 401/403; `completed ≥ maxRequests`.
- `runLoad({ scenario, url, routes, cookies, fetchImpl, now, sleep, random, arrivalRate?, maxRequests, out })` — closed-loop theo `vusAt`, open-loop khi có `arrivalRate`; `redirect: 'manual'`; timeout 30 s bằng `AbortSignal`; trả `{ stopReason, summary }`.
- `summarizeRun(records)`: `{ accounts, maxVus, maxInflight, completedRps, byTemplate: { count, p50, p95, p99, errorRate, status429, timeouts } }` (dùng `percentile` từ `measure-api.mjs`).
- `main(argv, { env, fetchImpl, stdout, stderr })`: `plan --scenario` không gọi guard, không `fetch`; `run` gọi `assertTargetAllowed` rồi `assertIsolatedDb` rồi `validateRoutes` trước mọi `fetch`; `month_end` ⇒ từ chối.

- [x] **Step 1: Viết test thất bại** `perf-load-run.test.ts`:
  - `plan never fetches` (`fetchImpl` là `vi.fn()`, gọi 0 lần với cả 7 kịch bản chạy được) và in `estRps`.
  - `run refuses before any fetch` cho từng thiếu sót: không cờ xác nhận; host `*.supabase.co`; host `*.vercel.app`; thiếu `PERF_LOAD_ALLOW`; `NUXT_NONPROD_DB_REF` = `PERF_PRODUCTION_DB_REF`; kịch bản `month_end`; route POST. Mỗi ca: `fetchImpl` gọi 0 lần, exit khác 0.
  - `closed loop follows the VU schedule` (đồng hồ giả, smoke rút gọn bằng stage tùy chỉnh trong test: số VU đồng thời ≤ `vusAt`).
  - `stops on error rate over 2% in 60s`, `stops on any 403`, `stops at max-requests`, `stops on monotonic inflight growth` (qua `evaluateStop` thuần và một lần qua `runLoad` với fetch giả trả 500).
  - `records only templates`: NDJSON không chứa `path`, cookie hay chuỗi UUID; stdout và stderr không chứa giá trị cookie.
  - `summary reports accounts, VUs, inflight and RPS separately`.
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/perf-load-run.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy lại Step 2. Kết quả mong đợi: PASS. Chạy `npm run perf:load -- plan --scenario expected`; kết quả mong đợi: in lịch và `estRps`, exit 0, không mạng. Chạy `npm run perf:load -- run --scenario smoke --base-url https://localhost:3000 --routes scripts/perf/load/routes.example.json`; kết quả mong đợi: từ chối vì thiếu cờ, exit khác 0 (kiểm guard, không gửi gì). Không chạy lệnh `run` nào khác.
- [x] **Step 5:** Commit với message `feat(perf): guarded Node load runner with dry-run plan and stop conditions (not run, DEC-08)`.

### Task 47: Mô hình chi phí và file giả định

**Files:**
- Create: `scripts/perf/cost-model.mjs`, `scripts/perf/cost-assumptions.json`
- Modify: `package.json` (`"perf:cost": "node scripts/perf/cost-model.mjs"`)
- Test: `tests/scripts/perf-cost-model.test.ts`

**Interfaces:**
- Mỗi đầu vào: `{ value: number | null, unit: string, basis: 'assumption' | 'source' | 'measured-mock' | 'public-pricing-unverified', note: string }`. `cost-assumptions.json` có `_notice: "Dự toán từ giả định — không phải số đo. Số thật: BLOCKED (DEC-08), usage/giá: PENDING (DEC-09)."` và các nhóm:
  - `ai`: `globalDaily 40`, `globalMinute 15`, `userDaily 10` (`source`, ghi `nuxt.config.ts`/`server/utils/ai-runtime.ts`); `activeAiUsers`, `peakMinutes` (`assumption`); `providerFreeDaily 50`, `providerFreeMinute 20` (`public-pricing-unverified`); `pricePerMTokIn/Out: null`; `tokensInPerCall`/`tokensOutPerCall` (`assumption`, output ≤ 1.200 theo source).
  - `ocr`: `enabled false`, `dailyBudgetUsd 1` (`source`).
  - `traffic`: `requestsPerDay` (`assumption`), `operationMix` (brief §8.3), `dashboardCacheHitRate` (`assumption`), `bytesPerRequestByGroup` (`assumption`).
  - `egress`: `snapshotBytes` S/M/L = `382859`/`1806491`/`5662153` (`measured-mock`, dòng `[mm05-snapshot-bytes]` v2), `backupMbPerNight` (`assumption`), `supabaseFreeUncachedGb 5`, `supabaseFreeCachedGb 5` (`public-pricing-unverified`).
  - `functions`: `cronInvocationsPerDay` (`assumption`), `vercelMonthlyInvocationLimit: null`.
- `computeCostModel(assumptions, { fixture: 'S'|'M'|'L' }): { lines: Array<{ id, label, value: number | 'UNPRICED' | 'UNVERIFIED', unit, basis, status?: 'ok'|'warn'|'reduce'|'shed' }>, notice }`; `basis` của dòng là yếu nhất theo thứ tự `source` > `measured-mock` > `public-pricing-unverified` > `assumption`.
- `formatMarkdown(result)`; `main(argv, { stdout, readFile })`.

- [x] **Step 1: Viết test thất bại** `perf-cost-model.test.ts`:
  - `provider calls are capped by the global daily quota` (`activeAiUsers 100` ⇒ 40/ngày, 1.200/tháng); `user cap binds when few users` (`activeAiUsers 2` ⇒ 20/ngày); `minute cap binds when peak minutes are few`.
  - `unknown price is UNPRICED, never 0`, và tổng chứa một dòng `UNPRICED` cũng là `UNPRICED`.
  - `threshold statuses follow brief §9` (69% `ok`, 70% `warn`, 85% `reduce`, 95% `shed`).
  - `backup example from the brief` (100 MB/đêm × 30 = 3 GB, ghi đúng đơn vị GB thập phân như brief).
  - `cached and uncached egress are never summed` (hai dòng riêng, so riêng với 5 GB mỗi loại; không có dòng tổng gộp).
  - `egress uses the fixture snapshot bytes and cache hit rate` (M, `hitRate 0` lớn hơn `hitRate 0.9`; tính tay một ca).
  - `OCR disabled is 0 with a note; enabled is a 30 USD monthly ceiling`.
  - `every line carries the weakest basis`; `markdown starts with the assumptions notice`.
  - `rejects an input without basis` (ném lỗi nêu khóa).
  - `cost-assumptions.json is valid and every value has a basis` (đọc file thật).
- [x] **Step 2:** Chạy `npx vitest run tests/scripts/perf-cost-model.test.ts`. Kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy lại Step 2. Kết quả mong đợi: PASS. Chạy `npm run perf:cost -- --assumptions scripts/perf/cost-assumptions.json --fixture M --format md`; chép output cho Task 48 (dự toán từ giả định).
- [x] **Step 5:** Commit với message `feat(perf): pure cost model with labelled assumptions (MM-G17, no real usage)`.

### Task 48: Mẫu báo cáo năng lực và quyết định rollout

**Files:**
- Create: `docs/changes/modular-monolith-ai-foundation/capacity-report.md`, `docs/changes/modular-monolith-ai-foundation/rollout-decision.md` (frontmatter `type: Verification Record`, `status: draft`, `tags`)
- Modify: `docs/changes/modular-monolith-ai-foundation/index.md` (liên kết hai file; dòng trạng thái thêm PR 02, 03, 05, 07 đã xong cục bộ, PR 08 đang làm, PR 06 BLOCKED DEC-11)
- Test: `npm run knowledge:check`

- [x] **Step 1: `capacity-report.md`** theo design §13.8 và brief §8.3 "Báo cáo cuối": khối môi trường (seed, SHA, runtime, vùng, gói compute, pool, cache, tải nền, CPU máy chạy runner); bảng kịch bản × lần chạy (≥ 3 cho expected và peak) với cột tài khoản, VU, request đồng thời tối đa, RPS hoàn thành, p50/p95/p99 theo nhóm, lỗi %, 429, timeout, lý do dừng, thời gian phục hồi; cột SLO brief §8.1; mọi ô số `BLOCKED (DEC-08)`. Mục "Dự toán tháng" chép output `perf:cost` của Task 47 dưới tiêu đề "Dự toán từ giả định — không phải số đo". Mục "Mức tải bền vững công bố": `BLOCKED (DEC-08)`; ghi rõ "Chưa có mức bảo đảm 30 hay 50 người đồng thời; stress 100 VU chỉ thăm dò". Lệnh chạy khi có môi trường (chỉ để tham khảo, có cảnh báo không chạy khi chưa có DEC-08).
- [x] **Step 2: `rollout-decision.md`**: (a) thứ tự sáu bước bật cờ và công tắc tắt từng bước (`NUXT_API_PERF_SAMPLE_RATE`, `NUXT_PUBLIC_PROPERTY_SUMMARY_V2`, `NUXT_DASHBOARD_SNAPSHOT_V2`, `NUXT_BUILDING_FINANCE_SUMMARY`, `NUXT_AI_READ_PILOT`, `NUXT_AI_MODEL_ENABLED`; `NUXT_AI_CHAT_ENABLED` tắt toàn bộ và là công tắc tắt của bước 5); (b) bảng go/no-go từng bước, cột trạng thái hiện tại (hầu hết `PENDING`/`BLOCKED`) — kết luận hiện tại **NO-GO cho mọi bước có cờ production** cho tới khi đủ bằng chứng; (c) các bước quay lui theo brief §11 (đổi biến môi trường trên Vercel rồi redeploy bản hiện tại, không cần build code mới; bước 5 tắt bằng `NUXT_AI_CHAT_ENABLED=false`, không bằng `NUXT_AI_READ_PILOT=false` một mình vì nó mở đường LLM cũ; `NUXT_AI_CHAT_ENABLED` và `NUXT_AI_READ_PILOT` lên cùng một deploy; giữ migration đã áp; không rollback dữ liệu tiền bằng backup; đối soát trước retry); (d) "Đánh đổi chấp nhận có điều kiện": F-1, M-3 đúng như design §13.8, kèm tín hiệu theo dõi và điều kiện mở lại; (e) checklist chủ dự án gom **mọi** dòng `- [ ]` trong mục "Checklist cho chủ dự án" và "Câu hỏi cho chủ dự án" của PR 02, 03, 05, 07 (và PR 08 từ bản sửa review cuối) trong `verification.md` cộng các mục PENDING của PR 04 (checklist trình duyệt và "Trước khi bật cờ `propertySummaryV2`"), nhóm theo bước rollout, mỗi dòng dẫn về mục gốc (liên kết `./verification.md#…`), không viết lại nội dung khác nghĩa.
- [x] **Step 3: Kiểm đủ checklist.** Đếm dòng `- [ ]` trong các mục nguồn của `verification.md` và số dòng gom trong `rollout-decision.md` (lệnh `grep -c`), ghi hai số vào cuối file; mục nào cố ý gộp thì ghi lý do. Không được thiếu.
- [x] **Step 4:** Chạy `npm run knowledge:check`. Kết quả mong đợi: PASS.
- [x] **Step 5:** Commit với message `docs(mm-08): capacity report and pilot rollout decision templates, numbers BLOCKED (DEC-08)`.

### Task 49: Đóng PR 08

**Files:**
- Modify:
  - `docs/changes/modular-monolith-ai-foundation/verification.md` (mục PR 08)
  - `docs/changes/modular-monolith-ai-foundation/baseline.md` (§12 "PR 08": công cụ có, số thật BLOCKED; liên kết capacity-report)
  - `docs/development/testing.md` (mục "Thử tải pilot": `perf:load plan`, điều kiện guard, `perf:cost`; cảnh báo không chạy khi chưa có DEC-08)
  - `docs/changes/zeno-house-v2-optimization/implementation-plan.md`: **update V2 P09-4** — thêm một câu: công cụ tải (`perf:load`, chỉ GET, guard DB ref) và mô hình chi phí (`perf:cost`) từ MM PR 08 có trong repo; số tải/egress vẫn BLOCKED (DEC-08). Không thêm task V2 mới.

- [x] **Step 1:** Chạy `npm run check:boundaries`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run knowledge:check`. Tất cả phải PASS.
- [x] **Step 2:** `verification.md`, mục PR 08: SHA, lệnh đã chạy (gồm `perf:load plan`, lệnh `run` bị từ chối, `perf:cost`), kết quả từng mục (guard: số ca từ chối có test; kịch bản khớp brief; runner không gọi `fetch` khi từ chối; mô hình chi phí `UNPRICED`/không cộng egress), ghi rõ **không có lần chạy tải nào**. Mức bằng chứng: V1–V2 PASS; V3 N/A (không đổi service); V4–V8 và mọi số tải/egress BLOCKED (DEC-08) hoặc PENDING (DEC-09). Ghi F-1, M-3 là đánh đổi PR 07 được giữ lại (liên kết `rollout-decision.md`). Câu hỏi cho chủ dự án: xem báo cáo plan PR 08.
- [x] **Step 3:** Chạy lại `npm run knowledge:check`. Commit với message `docs(mm-08): record PR 08 evidence, all load and cost numbers BLOCKED`.
- [ ] **Step 4:** Push và mở PR khi chủ dự án giao.

## PR 06 — MM-04A UX: bố cục Dashboard, trang tòa nhà và trợ lý

Thiết kế: design §13.6 (DEC-11 duyệt 23/12/2026). Nhánh `feat/mm-06-building-intelligence-ui`, nền là `feat/mm-08-load-cost-rollout`.

**Review Focus:** hơn 1.000 hóa đơn trong phạm vi; phạm vi không có tòa nào; hóa đơn qua ngày đến hạn nhưng còn gia hạn; lỗi tài chính khi phần còn lại vẫn tải được; đổi bộ lọc hoặc phạm vi khi đang tải.

### Task 50: Công nợ nhiều tòa ở Finance và hai endpoint

**Files:**
- Create: `server/domains/finance/overview.ts`, `server/services/dashboard/receivables.ts`, `server/api/dashboard/receivables.get.ts`, `server/api/buildings/[id]/receivables.get.ts`
- Modify: `app/types/finance.ts`, `app/utils/mappers/finance.ts`, `server/repositories/finance/building-receivables.ts`, `server/domains/finance/index.ts`, `server/domains/property/index.ts`
- Test: `tests/server/finance/receivables-overview.test.ts`

**Interfaces:**
- Produces: `ReceivableItem`, `BuildingReceivables`, `ReceivablesOverview`; `getReceivablesOverview(event, user, { buildingIds: string[] | null, allOverdue?: boolean }): Promise<ReceivablesOverview | null>`; `getBuildingReceivables(event, user, { buildingIdentifier })`.

- [x] **Step 1:** Viết test fail: tổng BI 9,5/27,2/18,5/18,2 triệu và 3 hóa đơn quá hạn; từng tòa khớp `BI_FINANCE_EXPECTED`; cờ tắt trả `null` và không truy vấn; thiếu `billing.read` trả 403; phạm vi rỗng không truy vấn; hơn 1.000 hóa đơn không bị cắt; giới hạn 5 mỗi nhóm; hóa đơn trong gia hạn không nằm ở nhóm quá hạn; không có dữ liệu người thuê; lỗi DB thì ném lỗi.
- [x] **Step 2:** Chạy test, kết quả mong đợi: FAIL.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy test và `npm run check:boundaries`, kết quả mong đợi: PASS. Commit.

### Task 51: Cờ, composable và khối dùng chung

**Files:**
- Create: `app/composables/useReceivables.ts`, `app/components/billing/BillingReceivableLedger.vue`, `app/components/billing/BillingReceivableItem.vue`, `app/utils/format/percent.ts`
- Modify: `nuxt.config.ts`
- Test: `tests/components/billing/receivables.test.ts`, `tests/composables/receivables.test.ts`

- [x] **Step 1:** Viết test fail: không gọi API khi tắt; lỗi không bị hiểu là "không có số"; bốn dòng công nợ đúng câu chữ; mục hóa đơn dẫn tới đúng hóa đơn.
- [x] **Step 2:** Cài đặt, chạy test, kết quả mong đợi: PASS. Commit.

### Task 52: Dashboard

**Files:**
- Create: `app/components/dashboard/{DashboardIntelligence,DashboardReceivablesPanel,DashboardOccupancyPanel,DashboardInvoiceQueue,DashboardBuildingTable}.vue`
- Modify: `app/pages/dashboard/index.vue`
- Test: `tests/components/DashboardIntelligence.test.ts`

- [x] **Step 1:** Viết test fail: số BI đúng; lọc một tòa đổi mọi khối; lỗi tài chính giữ nguyên phần phòng và giữ mục quá hạn ở việc cần xử lý; không có quyền thì ẩn khối tài chính; cờ tắt giữ bố cục cũ.
- [x] **Step 2:** Cài đặt, chạy test, kết quả mong đợi: PASS. Commit.

### Task 53: Trang tòa nhà và trợ lý

**Files:**
- Create: `app/components/buildings/{BuildingIntelligence,BuildingFloorMap}.vue`, `app/composables/buildings/useBuildingRooms.ts`
- Modify: `app/pages/dashboard/buildings/[id]/index.vue`, `app/components/app/AppAiDevChat.vue`
- Test: `tests/components/buildings/BuildingIntelligence.test.ts`, `tests/components/app/AppAiDevChat.test.ts`

- [x] **Step 1:** Viết test fail: năm ô số liệu; phòng xếp theo tầng, tầng cao trước; phòng nợ quá hạn ghi rõ kỳ; phòng lưu trữ không hiện; tòa hơn 200 phòng tải đủ; lỗi từng khối có "Thử lại".
- [x] **Step 2:** Cài đặt, chạy test, kết quả mong đợi: PASS. Commit.

### Task 54: Đóng PR 06

- [x] **Step 1:** Xem trên trình duyệt ở 1440 px và 390 px, giao diện sáng và tối; sửa lỗi thấy được.
- [x] **Step 2:** Chạy `npm test`, `npm run typecheck`, `npm run lint`, `npm run check:boundaries`, `npm run check:patterns`, `npm run knowledge:check`.
- [x] **Step 3:** Cập nhật `verification.md` và `rollout-decision.md` (cờ mới, trạng thái PR 06). Commit.
- [ ] **Step 4:** Push và mở PR khi chủ dự án giao.

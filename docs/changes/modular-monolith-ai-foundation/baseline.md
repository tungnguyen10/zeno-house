---
type: Baseline
title: "MM-00 baseline"
status: draft
tags: [architecture, baseline, evidence]
---

# MM-00: bản kiểm kê chỉ đọc

Lập ngày **20/12/2026** tại commit `e22f9fb9` (nhánh `feat/mm-00-inventory`). Baseline vi phạm trong
`scripts/module-boundaries/baseline.json` được sinh ở `b5d11252`; đầu ra `--report` tại `e22f9fb9` trùng số
liệu với baseline đó. Nguồn yêu cầu: [design §8](./design.md) và [brief §4, §11](./brief.md).

Phạm vi: chỉ đọc source, `supabase/migrations/**` và `supabase/sql-editor/**`. Không đổi code, migration,
dữ liệu hay flag. Không truy vấn DB. Mọi mục về trạng thái đã áp trên cloud ghi `PENDING`, lý do:
**chưa có truy vấn catalog chỉ đọc được duyệt**.

## 1. Biểu đồ phụ thuộc (mẫu số chỉ số "Phụ thuộc")

Lệnh: `npm run check:boundaries -- --report`. Đầu ra nguyên văn:

```
# Module boundary report

## Matrix (public / deep-import edges)

| from \ to | ai | billing | documents | finance | identity-access | leasing | notifications | operations | property | shared | tenancy | utilities |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ai | · | 0 / 29 | · | 0 / 1 | · | · | · | · | 0 / 6 | · | · | 0 / 6 |
| billing | · | · | · | 0 / 1 | · | 0 / 3 | · | 0 / 4 | 0 / 12 | · | 0 / 1 | 0 / 3 |
| documents | · | · | · | · | · | 0 / 6 | · | · | 0 / 4 | · | 0 / 2 | · |
| finance | · | 0 / 7 | · | · | · | 0 / 2 | · | 0 / 1 | · | · | · | · |
| identity-access | · | · | · | · | · | 0 / 2 | · | · | 0 / 5 | · | 0 / 2 | · |
| leasing | · | · | 0 / 2 | · | · | · | · | 0 / 2 | 0 / 6 | · | 0 / 6 | · |
| notifications | · | 0 / 9 | · | · | · | · | · | · | 0 / 5 | · | · | · |
| operations | · | 0 / 1 | · | · | · | · | · | · | 0 / 11 | · | 0 / 1 | · |
| property | · | · | · | · | 0 / 1 | 0 / 3 | · | 0 / 6 | · | · | · | · |
| shared | · | · | · | · | 0 / 2 | · | · | · | 0 / 2 | · | 0 / 1 | · |
| tenancy | 0 / 1 | 0 / 4 | 0 / 2 | · | 0 / 1 | 0 / 3 | 0 / 1 | 0 / 1 | 0 / 4 | · | · | · |
| utilities | · | 0 / 3 | · | · | · | · | · | · | 0 / 3 | · | · | · |

## Totals

- Valid edges: 1716
- Violation edges (deep-import): 178
- Unresolved imports: 0
- Unowned files: 0

## Cycles

- ai → billing → documents → finance → identity-access → leasing → notifications → operations → property → tenancy → utilities → ai
```

| Chỉ số | Giá trị tại MM-00 |
|---|---|
| Phụ thuộc | 1716 cạnh hợp lệ / 1894 cạnh đã phân giải (1716 + 178) |
| Cạnh chưa phân giải | 0 |
| File chưa có owner | 0 |
| Chu trình cấp module | 1 (một nhóm liên thông mạnh gồm cả 11 module) |
| Mục baseline | 179: 178 `deep-import`, 1 `cycle`, 0 `unowned`, 0 `unresolved`; mọi mục `owner: "TBD"`, `removeBy: "MM-09"` |

Giới hạn: chưa module nào có `server/domains/<tên>/index.ts`, nên cột "public" đều là 0. Auto-import của
Nitro/Nuxt chỉ trỏ vào `shared` nên không tạo cạnh liên module. Browser code chỉ gọi Supabase cho auth
(`app/middleware/auth.global.ts`, `app/composables/auth/useAuth.ts`), không gọi bảng nghiệp vụ.

## 2. Bảng use case (ba đường của PR 01)

Quyền theo actor lấy từ `app/utils/constants/permissions.ts`. Tenant bị chặn khỏi `/api/**` không thuộc
`/api/tenant/**` bởi `server/utils/api-namespace.ts:8-9` và `server/middleware/02.namespace.ts`.

| Use case | admin | owner | manager | tenant |
|---|---|---|---|---|
| Dashboard (`dashboard.read`, `:54`, `:160`) | mọi tòa | tòa được gán | tòa được gán | không |
| Chọn `data_scope` `qa`/`all` (`reporting.qa-scope`, `:104`) | có | không | không | không |
| Building Detail (`buildings.read`, `:9`, `:140`) | mọi tòa | tòa được gán, tòa ngoài phạm vi trả 404 | như owner | không |
| Danh sách phòng (`rooms.read`, `:17`, `:141`) | mọi tòa | tòa được gán | tòa được gán | không |
| Trợ lý (từng tool theo `requiredCapability`) | mọi tool | mọi tool | mọi tool | không |

### 2.1. Dashboard

| Use case | Actor | Route/tool/job | Service | Repository | RPC/bảng | Owner module | Test hiện có | Rủi ro |
|---|---|---|---|---|---|---|---|---|
| Xem tổng quan Dashboard | admin, owner, manager | `app/pages/dashboard/index.vue:38` → `app/composables/useDashboardSummary.ts:11` → `GET /api/dashboard/summary` (`server/api/dashboard/summary.get.ts:5-7`) | `DashboardService.getSummary` (`server/services/dashboard/index.ts:40`): capability `:45`, phạm vi `getReportingScope` `:48` (`server/utils/scope.ts:107-132`), cache `:56-60` | `DashboardRepository.getSummary` (`server/repositories/dashboard/index.ts:95`): gọi RPC `:141`, đếm phòng theo `room.status` `:156-176` | RPC `dashboard_source_snapshot` (`supabase/sql-editor/phase-3-final-dashboard-billing-rpcs.sql:6-54`, grant `service_role` `:171`) đọc `buildings`, `rooms` (`:43`, gồm cả phòng `archived`), `contracts`, `contract_occupants`, `tenants`, `billing_periods`, `invoices`, `invoice_charges` | operations | `tests/server/dashboard/{cache,cache-collision,envelope,large-snapshot,permissions}.test.ts`; `tests/components/Dashboard*.test.ts` | Phòng `archived` vào `total` mà không vào nhóm nào (`:157-163`); RPC không có trong migrations; cache trong bộ nhớ từng instance (MM-G24); nợ quá hạn gắn kỳ hiện tại `period: currentPeriod` (`:315`, lỗi brief §4) |
| Hiển thị lấp đầy theo tòa | như trên | `app/pages/dashboard/index.vue:291` → `app/components/dashboard/DashboardOccupancyList.vue:25` | như trên | như trên | như trên | operations (UI) | `tests/components/DashboardOccupancyList.test.ts` | Tỷ lệ tính trên `total` gồm phòng `archived` |

### 2.2. Building Detail

| Use case | Actor | Route/tool/job | Service | Repository | RPC/bảng | Owner module | Test hiện có | Rủi ro |
|---|---|---|---|---|---|---|---|---|
| Xem chi tiết tòa | admin, owner, manager | `app/pages/dashboard/buildings/[id]/index.vue:14` → `app/composables/buildings/useBuildingDetail.ts:6` → `GET /api/buildings/[id]` (`server/api/buildings/[id].get.ts:7`) | `BuildingService.get` (`server/services/buildings/index.ts:53-59`): capability `:54`, `assertBuildingScope(..., 'read')` `:57` trả 404 ngoài phạm vi (`server/utils/scope.ts:134-145`) | `BuildingRepository.findByIdentifier` (`server/repositories/buildings/index.ts:319-348`) | `buildings` với `rooms(count)` (`:333`), `building_services` (`:73`) | property | `tests/server/buildings.api.test.ts` (404 cho manager/owner ngoài phạm vi), `tests/server/buildings/repository.test.ts` | `totalRooms` đếm cả phòng `archived` (`app/utils/mappers/buildings.ts:31`) |
| Hero "Đang ở" | như trên | trang truyền `building` và `active-services` nhưng không truyền `occupiedRooms` (`app/pages/dashboard/buildings/[id]/index.vue:195-198`) | không có | không có | không có | property (UI) | `tests/components/buildings/components.test.ts:189-205` (chỉ test khi có prop) | `app/components/buildings/BuildingDetailHero.vue:55` hiện `occupiedRooms ?? 0`, nên luôn là 0 (R-021, MM-G19) |
| Danh sách phòng của tòa | admin, owner, manager | liên kết "Xem phòng" (`index.vue:294-299`) → `GET /api/rooms?building_id=` (`server/api/rooms/index.get.ts:7-19`) | `RoomService.list` (`server/services/rooms/index.ts:26-44`): capability `:31`, `getVisibleBuildingIds` `:33`; tòa ngoài phạm vi trả danh sách rỗng `:37-39` | `RoomRepository.findAll` (`server/repositories/rooms/index.ts:37-89`), loại `archived` khi không lọc trạng thái `:66-68` | `rooms` | property | `tests/server/rooms.api.test.ts` | Ngoài phạm vi trả rỗng, khác 404 của `GET /api/buildings/[id]` |
| Xem một phòng | như trên | `GET /api/rooms/[id]` (`server/api/rooms/[id].get.ts`), `GET /api/buildings/[id]/rooms/[room]` (`server/api/buildings/[id]/rooms/[room].get.ts:8`) | `RoomService.get` (`:46-52`), `RoomService.getByBuildingAndRoomSlug` (`:54-67`) | `RoomRepository.findByIdentifier` (`:335`), `findByBuildingAndRoomSlug` (`:104`) | `rooms`, `buildings` | property | `tests/server/rooms.api.test.ts:286` | Không có rủi ro mới |
| Endpoint con khác | như trên | `GET /api/buildings/[id]/readiness` (`readiness.get.ts:6`), `/api/buildings/[id]/contract-profile` (`index.vue:24-29`), `/api/building-services?building_id=` (`app/composables/buildings/useBuildingServices.ts:16`) | `BuildingContractProfileService.readiness`, dịch vụ tòa | `server/repositories/building-contract-profiles.ts`, `server/repositories/building-services/**` | `building_contract_profiles`, `building_services` | property | `tests/server/buildings/{readiness,contract-profile-api}.test.ts` | Không liên quan occupancy |

Phạm vi tòa giữa hai màn hình đã khác nhau: Building Detail dùng tòa được gán (`getAssignedBuildingIds`,
gồm tòa ẩn và tòa QA), còn Dashboard mặc định `real` dùng `getReportingScope` (bỏ tòa ẩn và tòa QA,
`server/utils/scope.ts:56-132`). Parity Dashboard ↔ Detail chỉ so được trên tòa có trong cả hai tập.

### 2.3. Trợ lý

Đường vào: `POST /api/ai/chat` (`server/api/ai/chat.post.ts:5-9`) → `streamAiChat`
(`server/services/ai/chat.ts:225`): tắt chat thì 503 (`:233`), rate limit theo người dùng (`:238`), giữ chỗ
quota toàn hệ thống và circuit breaker (`:244`), dựng tool (`:256`). Route không tự kiểm tra capability;
từng tool được lọc theo capability (`server/services/ai/tools.ts:96-101`) và cờ runtime
(`server/utils/ai-runtime.ts:83-91`).

**Cờ theo môi trường** (`nuxt.config.ts:68-76`): `aiChatEnabled`, `aiReadToolsEnabled`,
`aiMutationPlanningEnabled`, `aiMutationExecutionEnabled` và năm cờ hóa đơn có giá trị build là
`process.env.NODE_ENV !== "production"`. Nghĩa là bật ở dev, tắt ở production, trừ khi biến
`NUXT_AI_*_ENABLED` tương ứng ghi đè lúc chạy. Giá trị thật trên Vercel production: `PENDING` (DEC-09).
Tool `read` cần `readToolsEnabled`; tool `plan` cần `mutationPlanningEnabled`, và năm tool hóa đơn cần
thêm cờ riêng (`server/utils/ai-runtime.ts:67-73`).

| Tool | Chế độ, capability (`tools.ts:56-69`) | Cờ bật | Service | Repository | RPC/bảng | Owner module của đích | Test hiện có | Rủi ro |
|---|---|---|---|---|---|---|---|---|
| `get_user_context` | read, `dashboard.read` | `aiReadToolsEnabled` | gọi thẳng `getAssignedBuildingIds` (`tools.ts:110-115`) | `server/repositories/assignments.ts` (qua `scope.ts`) | `user_building_assignments` | shared/identity-access | `tests/server/ai/tool-policy.test.ts` | Phạm vi khác `list_buildings` và Dashboard (MM-G22) |
| `list_buildings` | read, `buildings.read` | `aiReadToolsEnabled` | `AiBuildingService.list` (`server/services/ai/buildings.ts`, qua facade Property `listBuildingRefMatches`, trang 1, tối đa 50 tòa, phạm vi `visible`) | `server/repositories/buildings/refs.ts` (repository Property; `server/repositories/ai/buildings.ts` đã xóa ở PR 07) | `buildings` | property | `tests/server/ai/building-service.test.ts` | PR 07: phân trang qua facade; trước PR 07 là tối đa 100 tòa (MM-G23, `.limit(100)`). Facade còn export thêm `listBuildingRefMatches` (có `address`, `updatedAt`) cho planner MM-05B; câu trả lời dùng `listBuildingRefs` |
| `get_meter_status` | read, `meter-readings.read` | `aiReadToolsEnabled` | `AiBuildingService.resolve` → `MeterReadingService.getBuildingStatus` (`server/services/meter-readings/index.ts:58-70`, scope `:68`) | `MeterReadingRepository.findBuildingRoomsStatus` (`server/repositories/meter-readings/index.ts:119`) | `rooms` + `contracts` (`:128`), `meter_readings` | utilities | `tests/server/meter-readings/**`; `tests/server/ai/tool-policy.test.ts` | Import sâu ai → utilities (MM-G06) |
| `get_billing_period_overview` | read, `billing.read` | `aiReadToolsEnabled` | `BillingPeriodService.getOverview` (`server/services/billing/periods.ts:287-298`) | `BillingPeriodRepository.findById`, `InvoiceRepository.listByPeriod` | `billing_periods`, `invoices`, `buildings` | billing | `tests/server/billing/workspace-bootstrap.test.ts` | Import sâu ai → billing (MM-G06) |
| `calculate_billing_draft` | **plan** (từ PR 07; trước đó read), `billing.read` | nhóm tool plan (ngoài pilot đọc) | `BillingDraftService.calculateDraft` (`server/services/billing/drafts.ts:123`) | `BillingSnapshotRepository.load` (`:145`; `server/repositories/billing/snapshot.ts:35-37`) | RPC `billing_period_input_snapshot`; **ghi** qua `ContractAmendmentService.applyDue` (`drafts.ts:138`) → RPC `apply_due_contract_amendments` (`server/repositories/contract-amendments/index.ts:214`) → `contracts` | billing (ghi vào leasing) | `tests/server/ai/{draft-summary,invoice-issue-planner}.test.ts` | PR 07 chuyển sang `plan` vì nó vẫn ghi (bản nháp chỉ đọc là MM-05B). Trước đó tool "read" có tác dụng ghi điều khoản hợp đồng đến hạn |
| `plan_open_billing_period` | plan, `billing.write` | `aiMutationPlanningEnabled` | `AiBillingPeriodPlanner.planOpen` (`server/services/ai/billing-period-planner.ts:19`) | `BillingPeriodRepository.findByBuildingPeriod` (`:33`), `AiActionService.createPlan` (`:42`) | `billing_periods`, `ai_action_plans` | ai/billing | `tests/server/ai/billing-period-planner.test.ts` | Ngoài pilot (MM-05B) |
| `preview_meter_import` | plan, `meter-readings.write` | `aiMutationPlanningEnabled` | `AiMeterPlanner.planImport` (`server/services/ai/meter-planner.ts:30`) | `createPlan` (`:60`) | `ai_messages`, `ai_action_plans`, `meter_readings` | ai/utilities | `tests/server/ai/{meter-planner,meter-import-preview,meter-import-parser}.test.ts` | Ngoài pilot |
| `plan_meter_reading_update` | plan, `meter-readings.write` | `aiMutationPlanningEnabled` | `AiMeterPlanner.planUpdate` (`:81`) | `MeterReadingRepository.findById` (`:88`), `BillingPeriodRepository` (`:91`), `InvoiceRepository.listByPeriod` (`:98`), `createPlan` (`:104`) | `meter_readings`, `billing_periods`, `invoices`, `ai_action_plans` | ai/utilities | `tests/server/ai/meter-planner.test.ts` | Ngoài pilot |
| `plan_utility_usage_override` | plan, `billing.write` | `aiMutationPlanningEnabled` | `AiUtilityOverridePlanner.plan` (`server/services/ai/utility-override-planner.ts:30`) | `BillingPeriodRepository` (`:43`), `RoomRepository.listByBuilding` (`:49`), `InvoiceRepository` (`:58`), `BillingUtilityUsageRepository` (`:62`), `createPlan` (`:79`) | `billing_periods`, `rooms`, `invoices`, `billing_utility_usages`, `ai_action_plans` | ai/utilities | `tests/server/ai/utility-override.test.ts` | Ngoài pilot; import sâu ai → property |
| `plan_invoice_issue` | plan, `billing.write` | thêm `aiInvoiceIssueEnabled` | `AiInvoiceIssuePlanner.plan` (`server/services/ai/invoice-issue-planner.ts:18`) | `BillingDraftService` (gồm `applyDue`), `BuildingRepository.findById` (`:26`), `createPlan` (`:47`) | như `calculate_billing_draft` + `ai_action_plans` | ai/billing | `tests/server/ai/invoice-issue-planner.test.ts` | Ngoài pilot |
| `plan_record_invoice_payments` | plan, `billing.write` | thêm `aiInvoicePaymentEnabled` | `AiInvoicePaymentPlanner.plan` (`server/services/ai/invoice-payment-planner.ts:136`) | `BillingPeriodRepository` (`:118`, `:122`), `RoomRepository.listByBuilding` (`:151`), `InvoiceRepository.listByPeriod` (`:152`), `createPlan` (`:208`) | `billing_periods`, `rooms`, `invoices`, `ai_action_plans` | ai/finance | `tests/server/ai/{invoice-payment-planner,invoice-payment-contract}.test.ts` | Ngoài pilot |
| `plan_void_invoice` | plan, `billing.corrections` | thêm `aiInvoiceVoidEnabled` | `AiInvoiceCorrectionPlanner.planVoid` (`server/services/ai/invoice-correction-planner.ts:33`) | `BillingPeriodRepository.findById` (`:26`), `createPlan` (`:44`) | `invoices`, `billing_periods`, `ai_action_plans` | ai/billing | `tests/server/ai/invoice-correction-planner.test.ts` | Ngoài pilot |
| `plan_reissue_invoice` | plan, `billing.corrections` | thêm `aiInvoiceReissueEnabled` | `planReissue` (`:71`) | `InvoiceRepository.findActiveByPeriodContract` (`:79`), `BillingAuditRepository` (`:116`), `createPlan` (`:121`) | `invoices`, `billing_audit_events`, `ai_action_plans` | ai/billing | như trên | Ngoài pilot |
| `plan_paid_invoice_adjustment` | plan, `billing.corrections` | thêm `aiInvoiceAdjustmentEnabled` | `planPaidAdjustment` (`:157`) | `createPlan` (`:181`) | `invoices`, `ai_action_plans` | ai/billing | như trên | Ngoài pilot |

Mọi tool plan chỉ tạo `ai_action_plans` (`server/repositories/ai/actions.ts:26`); việc thực thi đi qua
`/api/ai/actions/**` với cờ `aiMutationExecutionEnabled` (`server/utils/ai-runtime.ts:93-97`), nằm ngoài ba
đường của PR 01. Test chung cho cờ và chính sách: `tests/server/ai/{runtime-contract,production-runtime,tool-policy}.test.ts`.

## 3. Bản đồ writer

Cách lấy: quét `server/**` và `app/**` tìm `.from('<bảng>')` có `.insert|update|upsert|delete` trong cùng
chuỗi lệnh; quét `supabase/migrations/**` và `supabase/sql-editor/**` tìm `insert into|update|delete from
public.<bảng>`, rồi gán vào function chứa nó và lấy bản định nghĩa cuối trong migrations. Trigger lấy từ
`create trigger ... on public.<bảng>`. Owner theo `scripts/module-boundaries/modules.mjs`.

Trạng thái đã áp trên cloud (function, trigger, grant, RLS, cron) của mọi dòng dưới đây: `PENDING`, chưa có
truy vấn catalog chỉ đọc được duyệt. Riêng các function có bản trong cả `sql-editor` và migrations
(`bulk_master_data_action`, `contract_checkout_*`, `billing_period_input_snapshot`, `billing_audit_search_page`,
`operations_report_snapshot`, `allocate_shared_expense`) thì chưa biết bản nào đang chạy trên cloud.

### 3.1. `rooms` (owner: property)

| Writer | Loại | Vị trí | Module của caller | Điều kiện / ghi chú |
|---|---|---|---|---|
| `RoomRepository.insert` | TS insert | `server/repositories/rooms/index.ts:167` | property | `status` mặc định `available` (`:174`); `RoomService.create` chặn `occupied` (`server/services/rooms/index.ts:71-73`) |
| `RoomRepository.update` | TS update | `:195` | property | Đặt `status` theo input (`:199`); trigger chặn đổi trái hợp đồng |
| `RoomRepository.reconcileContractOccupancy` | TS update | `:224-245` | leasing (gọi từ `server/services/contracts/index.ts:370`, `:389`) | Chỉ đổi `occupied`↔`available` khi trạng thái cũ khớp (`:233`) |
| `RoomRepository.softArchive` | TS update | `:321-326` | property | `status = 'archived'`, kể cả khi còn hợp đồng hiệu lực (`RoomService.remove` với `force`, `server/services/rooms/index.ts:122-133`) |
| `create_rooms_batch` | SQL insert | `supabase/migrations/20261111090000_create_building_with_rooms.sql:66-68` | property (qua `create_building_with_rooms`, `create_rooms_batch_idempotent`, `supabase/migrations/20261208100000_phase01_setup_retry_integrity.sql:102`, `:223`) | Luôn `available` |
| `bulk_master_data_action` | SQL update | `supabase/migrations/20261208095000_phase01_room_integrity.sql:146-150`; bản cũ `supabase/sql-editor/phase-2-report-and-bulk-rpcs.sql:131` | property (gán tạm, `server/repositories/bulk-actions.ts:42`) | `archive`→`archived`, `activate`→`available`, `set_maintenance`→`maintenance` |
| `clone_building_for_qa_sanitized` | SQL insert/update | `supabase/migrations/20261208120000_phase01_qa_clone_privacy.sql:320-325`, `:584-590` | property (`server/repositories/buildings/qa.ts:77`) | Chép trạng thái phòng nguồn (`archived`→`available`, đặt lại `archived` sau khi chép hợp đồng) |
| `clone_building_for_qa` | SQL insert | `supabase/migrations/20261205090000_qa_building_clone.sql:373` | không có caller | Đã thu quyền cả `service_role` (`20261208120000_phase01_qa_clone_privacy.sql:653`) |
| `contract_checkout_return` | SQL update | `supabase/migrations/20261010140000_checkout_per_person_utilities.sql:158` | leasing (`server/repositories/checkout.ts:97`) | `occupied`→`available` nếu không còn hợp đồng `active` khác trong phòng |
| `create_contract_full` | SQL update | `supabase/migrations/20261210110000_deposit_reconcile_and_create_receipt.sql:244-246` | leasing (`server/repositories/contracts/index.ts:370`) | `occupied` khi hợp đồng vừa tạo `active`, cùng transaction |
| `delete_room_with_audit` | SQL delete | `supabase/migrations/20261208110000_phase01_room_delete_audit.sql:24` | property (`server/repositories/rooms/index.ts:249`) | Trigger `rooms_phase01_delete` chặn khi còn hợp đồng hoặc chỉ số |
| Backfill một lần | SQL update | `supabase/migrations/20260617000002_add_room_slugs_codes.sql:4-8`, `:19-23` | không có | Chỉ `slug`, `code` |
| Trigger | — | `rooms_set_updated_at` (`20260514000002_create_rooms.sql:23`), `rooms_phase01_status`, `rooms_phase01_insert_occupied`, `rooms_phase01_delete` (`20261208095000_phase01_room_integrity.sql:103-123`) | — | Xem §4 |

### 3.2. `buildings` (owner: property)

| Writer | Loại | Vị trí | Module của caller | Ghi chú |
|---|---|---|---|---|
| `BuildingRepository.insert` | TS insert | `server/repositories/buildings/index.ts:362` | property | |
| `BuildingRepository.setVisibility` | TS update | `:180` | property | `is_hidden` |
| `BuildingRepository.update` | TS update | `:476` | property | Cả `status` |
| `BuildingRepository.softArchive` | TS update | `:524` | property | `status = 'inactive'` |
| `BuildingManagementContactRepository.update` | TS update | `server/repositories/buildings/management-contact.ts:19` | property | |
| `create_building_with_rooms` | SQL insert | `supabase/migrations/20261208100000_phase01_setup_retry_integrity.sql:76` | property (`server/repositories/buildings/index.ts:391`) | |
| `clone_building_for_qa_sanitized` | SQL insert | `supabase/migrations/20261208120000_phase01_qa_clone_privacy.sql:245` | property | |
| `delete_building_with_audit` | SQL delete | `supabase/migrations/20260812150000_harden_event_audit.sql:259` | property (`server/repositories/buildings/index.ts:489`) | |
| Backfill một lần | SQL update | `20260614000000_add_building_slugs.sql:30`, `20260617000001_add_building_codes.sql:26` | không có | |
| Trigger | — | `buildings_set_updated_at` (`20260514000000_create_buildings.sql:26`), `buildings_lock_qa_flag` (`20261205090000_qa_building_clone.sql:47`) | — | |

### 3.3. `contracts` (owner: leasing)

| Writer | Loại | Vị trí | Module của caller | Ghi chú |
|---|---|---|---|---|
| `ContractRepository.insert` | TS insert | `server/repositories/contracts/index.ts:277` | không tìm thấy caller | Chưa rõ còn dùng không |
| `ContractRepository.update` | TS update | `:404` | leasing (`server/services/contracts/index.ts:362`) | Service chặn `active`→khác (`:333-335`) |
| `ContractRepository.remove` | TS delete | `:432` | leasing (`removeWithCascade` `:461`) | Service chặn xoá hợp đồng `active` (`:441`); DB không có trigger chặn |
| `create_contract_with_handover` | SQL insert | `supabase/migrations/20261001143337_contract_checkout_settlement.sql:523`, insert `:578` | leasing, qua `create_contract_full` → `create_contract_with_handover_and_inventory` (`20261210110000_deposit_reconcile_and_create_receipt.sql:184`) | |
| `renew_contract_atomic` | SQL update/insert | `supabase/migrations/20261210090000_deposit_held_received_funds.sql:93`, ghi `:171` trở đi | leasing (`server/repositories/contract-renewals/index.ts:47`) | Hợp đồng cũ `renewed`, hợp đồng mới `active` cùng phòng, cùng transaction |
| `contract_checkout_return` | SQL update | `20261010140000_checkout_per_person_utilities.sql:154` | leasing | `active`→`terminated` |
| `bulk_master_data_action` | SQL update | `20261208095000_phase01_room_integrity.sql:177` | property (gán tạm) | `terminate`; service chặn trước (`server/services/contracts/index.ts:479-481`) và trigger `contract_checkout_lifecycle` chặn `active`→`terminated` ngoài trả phòng |
| `publish_contract_amendment`, `apply_due_contract_amendments` | SQL update | `supabase/migrations/20260814095628_contract_amendments.sql:362`, `:575` | leasing (`server/repositories/contract-amendments/index.ts:187`, `:214`); cron `contract-amendments-apply-due` (`:657`) qua `/api/internal/contracts/amendments/apply-due`; billing qua `server/services/billing/drafts.ts:138`, `server/services/billing/grid.ts:323` | Chỉ điều khoản tiền, không đổi `status`/`room_id` |
| `clone_building_for_qa_sanitized` | SQL insert | `20261208120000_phase01_qa_clone_privacy.sql:378` | property | |
| Backfill một lần | SQL update | `20260531000000_contracts_backfill_building_id.sql:19`, `20260615000000_document_codes.sql:20`, `20260617000004_update_contract_codes.sql:5` | không có | |
| Trigger | — | `contracts_set_updated_at` (`20260515000000_create_contracts.sql:27`), `contracts_enforce_amendment_lifecycle` (`20260814095628_contract_amendments.sql:538`), `contract_checkout_lifecycle` (`20261001143337_contract_checkout_settlement.sql:454`), `contract_deposit_source_insert/update` (`20261110090000_contract_deposit_single_source.sql:50-51`), `contracts_tenant_availability` (`20261118120000_tenant_availability_guard.sql:60`), `contracts_phase01_room_lock` (`20261208095000_phase01_room_integrity.sql:116`) | — | Chỉ mục duy nhất `contracts_one_active_per_room` (`20260515000000_create_contracts.sql:22-24`) |

### 3.4. `invoices` (owner: billing)

| Writer | Loại | Vị trí | Module của caller |
|---|---|---|---|
| `InvoiceRepository.issueOne` | TS insert/delete | `server/repositories/billing/invoices.ts:350`, `:393` | billing |
| `InvoiceRepository.voidById`, `linkSupersededBy`, `updatePaymentTotals` | TS update | `:449`, `:470`, `:486` | billing |
| `BuildingInvoiceProfileRepository.backfillLegacySnapshots` | TS update | `server/repositories/building-invoice-profiles.ts:243` | property (ghi xuyên module) |
| `issue_period_invoices`, `issue_and_pay`, `reissue_invoice_with_audit` | SQL insert/update | `supabase/migrations/20260806155944_unify_invoice_due_dates.sql:45`, `:241`, `:157`; thân ghi nằm ở bản cũ đã đổi tên `*_legacy` (`:40`, `:152`) | billing (`invoices.ts:154`, `:185`; `server/services/billing/issue-and-pay.ts:113`) |
| `void_invoice_with_audit`, `add_invoice_adjustment_with_audit` | SQL update | `supabase/migrations/20260714063549_ai_invoice_operations.sql:284`, `:623` | billing (`invoices.ts:170`, `:208`) |
| `record_bulk_payments` (qua `record_bulk_payments_idempotent`) | SQL update | `supabase/migrations/20261105140000_atomic_billing_close.sql:342`; `20261209100000_billing_payment_idempotency.sql` | finance (`server/services/billing/payments.ts:216`) |
| `record_ai_invoice_payments_with_audit` | SQL update | `supabase/migrations/20260803042715_add_ai_invoice_payments.sql:159` | finance (`server/repositories/billing/payments.ts:85`) |
| `unissue_billing_period_atomic` | SQL update | `supabase/migrations/20261209090000_billing_unissue_atomic.sql:105` | billing (`server/repositories/billing/periods.ts:96`) |
| `refresh_invoice_profile_snapshot_with_audit`, `upsert_building_invoice_profile` | SQL update | `20260812150000_harden_event_audit.sql:225`; `20260720144500_add_building_invoice_profile.sql:210` | property (`building-invoice-profiles.ts:314`, `:171`) |
| `contract_checkout_confirm`, `contract_checkout_issue_final`, `contract_checkout_correct`, `contract_checkout_undo_cash` | SQL insert/update | `supabase/migrations/20261001143337_contract_checkout_settlement.sql:288`, `:342`, `:802`, `:859`; bản khác trong `supabase/sql-editor/checkout-upgrade-existing-schema.sql` | leasing (`server/repositories/checkout.ts:79-136`) |
| `clone_building_for_qa_sanitized` | SQL insert | `20261208120000_phase01_qa_clone_privacy.sql:516` | property |
| Backfill một lần | SQL update | `20260615000000_document_codes.sql:49` | không có |
| Trigger | `invoices_set_updated_at`, `invoices_set_invoice_profile_snapshot`, `invoices_enqueue_email_delivery`, `checkout_invoice_history`, `billing_period_closed_guard`, `a_checkout_invoice_code`, `invoices_enqueue_tenant_notification` | `20260611000001_billing_legacy_cleanup.sql:255`, `20260720144500_add_building_invoice_profile.sql:146`, `20260723103000_add_invoice_email_delivery.sql:303`, `20261001143337_contract_checkout_settlement.sql:496`, `20261105140000_atomic_billing_close.sql:462`, `20261110100000_checkout_invoice_sequential_code.sql:20`, `20261201090000_tenant_notifications_inbox.sql:244` | billing, notifications |

### 3.5. `invoice_payments` (owner: finance)

| Writer | Loại | Vị trí | Module của caller |
|---|---|---|---|
| `InvoicePaymentRepository.insert`, `deleteById`, `softDelete` | TS insert/delete/update | `server/repositories/billing/payments.ts:178`, `:195`, `:207` | finance |
| `record_bulk_payments` | SQL insert | `supabase/migrations/20261105140000_atomic_billing_close.sql:328` | finance |
| `record_ai_invoice_payments_with_audit` | SQL insert | `supabase/migrations/20260803042715_add_ai_invoice_payments.sql:144` | finance (caller từ AI executor) |
| `issue_and_pay` | SQL insert (thân `issue_and_pay_legacy`) | `supabase/migrations/20260806155944_unify_invoice_due_dates.sql:241-266` | billing (ghi xuyên module) |
| `contract_checkout_confirm`, `contract_checkout_correct`, `contract_checkout_undo_cash` | SQL insert/update | `20261001143337_contract_checkout_settlement.sql:301`, `:811`, `:857` | leasing (ghi xuyên module) |
| `clone_building_for_qa_sanitized` | SQL insert | `20261208120000_phase01_qa_clone_privacy.sql:564` | property |
| Trigger | `invoice_payments_set_updated_at`, `checkout_allocation_immutable`, `checkout_allocation_balance`, `billing_period_closed_guard` | `20260611000001_billing_legacy_cleanup.sql:260`, `20261001143337_contract_checkout_settlement.sql:469`, `:520`, `20261105140000_atomic_billing_close.sql:457` | |

### 3.6. `billing_periods` (owner: billing)

| Writer | Loại | Vị trí | Module của caller |
|---|---|---|---|
| `BillingPeriodRepository.insert`, `updateStatus` | TS insert/update | `server/repositories/billing/periods.ts:236`, `:257` | billing |
| `open_or_get_billing_period_with_audit` | SQL insert | `supabase/migrations/20260714044355_ai_billing_period_operations.sql:47` | billing (`periods.ts:127`) |
| `close_billing_period_atomic`, `reopen_billing_period_atomic` | SQL update | `supabase/migrations/20261105140000_atomic_billing_close.sql:88`, `:200` | billing (`periods.ts:51`, `:78`); cron `operations-report-auto-close` (`20260727103000_migrate_nitro_schedulers_to_supabase_cron.sql:49`) → `/api/internal/operations-report/auto-close` → `server/services/billing/month-end-close.ts` |
| `unissue_billing_period_atomic` | SQL update | `20261209090000_billing_unissue_atomic.sql:132` | billing |
| `record_bulk_payments`, `record_ai_invoice_payments_with_audit` | SQL update | `20261105140000_atomic_billing_close.sql:381`, `20260803042715_add_ai_invoice_payments.sql:193` | finance (ghi xuyên module) |
| `contract_checkout_confirm`, `contract_checkout_issue_final`, `contract_checkout_charge` | SQL insert | `20261001143337_contract_checkout_settlement.sql:283`, `:337`, `:410` | leasing (ghi xuyên module) |
| `issue_period_invoices`, `issue_and_pay` (bản `_legacy`) | SQL update | chưa phân giải: thân nằm ở bản định nghĩa trước `20260806155944` đã đổi tên | billing |
| `clone_building_for_qa_sanitized` | SQL insert/update | `20261208120000_phase01_qa_clone_privacy.sql:467` | property |
| Trigger | `billing_periods_set_updated_at` | `20260611000001_billing_legacy_cleanup.sql:250` | |

### 3.7. Các bảng nghiệp vụ còn lại (writer `PENDING`)

Mẫu số lấy từ `app/types/database.types.ts` (schema `public`, mục `Tables`, 72 bảng; hai view
`contract_browse_rows`, `invoice_browse_rows` không tính). File này phản ánh schema cloud lúc sinh type gần
nhất, nên trùng khớp với cloud hiện tại là `PENDING`. Owner là gán đề xuất theo `modules.mjs`; writer
của 66 bảng dưới đây `PENDING`.

| Owner | Bảng |
|---|---|
| identity-access | `access_requests`, `user_building_assignments` |
| property | `building_contract_profiles`, `building_inventory_templates`, `building_invoice_email_settings` (gán tạm), `building_invoice_profiles` (gán tạm), `building_services`, `room_inventory_items`, `service_catalog` |
| tenancy | `tenants`, `tenant_user_links`, `identity_ocr_usage`, `support_requests` (gán tạm) |
| leasing | `contract_amendments`, `contract_checkouts`, `contract_checkout_final_bills`, `contract_checkout_refunds`, `contract_checkout_sources`, `contract_checkout_statements`, `contract_create_drafts`, `contract_inventory_items` (gán tạm), `contract_occupants`, `contract_renewals`, `contract_services`, `contract_vehicles` |
| utilities | `meter_readings`, `billing_utility_usages` |
| billing | `invoice_charges`, `billing_incidental_charges`, `billing_audit_events` |
| finance | `contract_payments`, `contract_deposit_shortfall_acks` |
| operations | `building_expenses`, `building_fixed_costs`, `building_other_incomes`, `building_reserve_fund_rates`, `building_profit_allocation_lines`, `building_profit_allocations`, `building_profit_distributions`, `building_profit_share_plan_lines`, `building_profit_share_plans`, `building_profit_shareholders`, `operations_report_periods`, `prepaid_expenses`, `recurring_expenses`, `reserve_fund_transactions`, `reserve_funds`, `shared_expenses`, `shared_expense_buildings` |
| documents | `contract_documents` |
| notifications | `building_tenant_notification_settings`, `invoice_email_deliveries`, `invoice_email_webhook_events`, `tenant_announcements`, `tenant_notifications`, `tenant_notification_recipients`, `tenant_push_deliveries`, `tenant_push_subscriptions` |
| ai | `ai_action_plans`, `ai_conversations`, `ai_messages`, `ai_global_daily_quotas`, `ai_provider_circuits`, `ai_rate_limit_buckets` |
| shared | `audit_events`, `audit_operations` |

**Chỉ số Ownership tại MM-00:** 6 bảng có owner và đủ writer đã kiểm tra trong source / 72 bảng. Phần cloud
của cả 6 bảng vẫn `PENDING`.

## 4. `rooms.status = 'occupied'` có luôn đi cùng hợp đồng hiệu lực không (design §7.2)

### 4.1. Ràng buộc trong DB

Migration `supabase/migrations/20261208095000_phase01_room_integrity.sql`:

- `rooms_phase01_status` (`:103-106`), `before update of status on rooms`, gọi `guard_phase01_room_status`
  (`:8-40`): đặt `occupied` mà phòng không có hợp đồng `active` thì lỗi `ROOM_ACTIVE_CONTRACT_REQUIRED`
  (`:35-37`); đặt `available`/`maintenance` khi còn hợp đồng `active` thì lỗi `ROOM_HAS_ACTIVE_CONTRACTS`
  (`:32-34`); `archived` luôn được phép (`:23-26`).
- `rooms_phase01_insert_occupied` (`:108-113`), constraint trigger hoãn đến commit, kiểm phòng chèn mới
  với `occupied`.
- `contracts_phase01_room_lock` (`:115-118`) chỉ khoá phòng và chặn hợp đồng `active` vào phòng
  `maintenance`/`archived` (`:62-75`). Nó **không** đặt lại `rooms.status` khi hợp đồng đổi phòng hay rời `active`.
- `contract_checkout_lifecycle` (`supabase/migrations/20261001143337_contract_checkout_settlement.sql:442-454`):
  hợp đồng `active` chỉ chuyển sang `terminated`/`expired` bên trong `contract_checkout_return` (`:445`).
- `contracts_one_active_per_room` (`20260515000000_create_contracts.sql:22-24`): tối đa một hợp đồng `active` mỗi phòng.
- Không có cron hay job nào tự chuyển hợp đồng sang `expired` (đã grep `set status = 'expired'|'terminated'`
  trong migrations và sql-editor).

Migration ghi rõ "No historical data is rewritten" (`:2`): trigger chỉ kiểm lúc ghi, không rà dữ liệu cũ.

### 4.2. Mọi writer của `rooms.status`

| Writer | Vị trí | Trạng thái đặt | Điều kiện | Khớp hợp đồng? |
|---|---|---|---|---|
| `RoomService.create` → `RoomRepository.insert` | `server/services/rooms/index.ts:69-77`, `server/repositories/rooms/index.ts:167-174` | `available`/`maintenance` | Chặn `occupied` ở service (`:71-73`) và trigger hoãn | Khớp |
| `RoomService.update` → `RoomRepository.update` | `server/services/rooms/index.ts:89-96`, `server/repositories/rooms/index.ts:195-199` | theo input | Trigger `rooms_phase01_status` | Khớp |
| `RoomService.remove(force)` → `softArchive` | `server/services/rooms/index.ts:122`, `server/repositories/rooms/index.ts:321-326` | `archived` | Được phép khi còn hợp đồng `active` | Khớp với `occupied` (phòng không còn `occupied`); hợp đồng `active` nằm trong phòng `archived` không được đếm |
| `RoomService.bulkAction` → `bulk_master_data_action` | `server/services/rooms/index.ts:202`, `supabase/migrations/20261208095000_phase01_room_integrity.sql:143-160` | `archived`/`available`/`maintenance` | Trigger; dòng lỗi trả `has_active_contracts` | Khớp |
| `ContractService.update`, nhánh trả phòng cũ | `server/services/contracts/index.ts:362`, rồi `:367-381` (`reconcileContractOccupancy` `:370`) | `available` | Hợp đồng đang `active` đổi phòng (`roomChanged`); nhánh rời `active` đã bị chặn ở `:333-335` | **Có thể lệch**: hợp đồng được chuyển phòng ở `:362`, phòng cũ chỉ được trả ở lệnh thứ hai `:370`, không cùng transaction. Giữa hai lệnh, hoặc nếu lệnh thứ hai lỗi, phòng cũ vẫn `occupied` mà không còn hợp đồng `active` |
| `ContractService.update`, nhánh nhận phòng mới | `server/services/contracts/index.ts:386-400` (`:389`) | `occupied` | Hợp đồng đổi phòng hoặc kích hoạt lại; chỉ khi phòng mới đang `available` | Không tạo `occupied` sai (trigger chặn), nhưng có thể để hợp đồng `active` nằm trong phòng `available` nếu lệnh `:389` lỗi |
| `create_contract_full` | `supabase/migrations/20261210110000_deposit_reconcile_and_create_receipt.sql:244-246` | `occupied` | Hợp đồng vừa tạo `active`, cùng transaction | Khớp |
| `contract_checkout_return` | `supabase/migrations/20261010140000_checkout_per_person_utilities.sql:154-158` | `available` | Cùng transaction với `contracts.status = 'terminated'`; chỉ khi không còn hợp đồng `active` khác | Khớp |
| `renew_contract_atomic` | `supabase/migrations/20261210090000_deposit_held_received_funds.sql:93` | không đổi phòng | Hợp đồng cũ `renewed`, hợp đồng mới `active` cùng phòng, cùng transaction | Khớp |
| `create_rooms_batch` | `supabase/migrations/20261111090000_create_building_with_rooms.sql:66-68` | `available` | Luôn | Khớp |
| `clone_building_for_qa_sanitized` | `supabase/migrations/20261208120000_phase01_qa_clone_privacy.sql:320-325`, `:584-590` | trạng thái nguồn | Trigger hoãn kiểm `occupied` lúc commit | Khớp trên tòa QA |
| `clone_building_for_qa` | `supabase/migrations/20261205090000_qa_building_clone.sql:373-377` | trạng thái nguồn | Đã thu quyền (`20261208120000_phase01_qa_clone_privacy.sql:653`) | Không còn chạy theo source |
| `create_contract_with_handover(_and_inventory)` gọi trực tiếp | `supabase/migrations/20261001143337_contract_checkout_settlement.sql:523`; `server/repositories/contracts/index.ts:337` | không đặt `rooms.status` | Repository `createWithHandover` không có caller TS | Không tạo lệch qua app |
| Xoá hợp đồng | `server/services/contracts/index.ts:441`, `server/repositories/contracts/index.ts:432` | không đặt `rooms.status` | Service chặn hợp đồng `active`; DB không có trigger chặn | Khớp qua app; SQL trực tiếp không bị chặn |
| Dữ liệu trước `20261208095000` | trả phòng `legacy` và các đường ghi cũ | — | `supabase/sql-editor/checkout-upgrade-final-check.sql:12-16` đã có câu đếm `occupied_legacy_rooms_without_active_contract` cho đúng trường hợp này | **Có thể lệch** |

### 4.3. Kết luận

**Có thể lệch:** `server/services/contracts/index.ts:362` → `:370` (đổi phòng hợp đồng `active`: hai lệnh
riêng, không cùng transaction) và dữ liệu có từ trước
`supabase/migrations/20261208095000_phase01_room_integrity.sql` (trigger không rà dữ liệu cũ; gồm trả phòng
`legacy`). Mọi đường ghi khác khớp theo source.

Chiều ngược lại cũng có thể lệch: hợp đồng `active` trong phòng `available` (`:389` lỗi sau `:362`) hoặc trong
phòng `archived` (được phép có chủ đích). Cả hai làm `occupied` thấp hơn số hợp đồng hiệu lực.

Theo design §7.2, PR 04 vẫn dùng `room.status` và ghi lệch thành cảnh báo dữ liệu, không sửa khi đọc.
Xác minh trên cloud (đếm phòng `occupied` không có hợp đồng `active`, và ngược lại): `PENDING`, chưa có truy
vấn catalog chỉ đọc được duyệt.

## 5. Phân loại Keep / Wrap / Refactor / New

Phạm vi: các thành phần trong ba use case ở §2. "Wrap" là đặt sau điểm vào công khai của module mà chưa
đổi logic. Đếm theo thành phần, không quy đổi ra tỷ lệ.

| # | Thành phần | Use case | Loại | Ghi chú |
|---|---|---|---|---|
| 1 | `app/pages/dashboard/index.vue` | Dashboard | Keep | |
| 2 | `app/components/dashboard/DashboardOccupancyList.vue` | Dashboard | Keep | |
| 3 | `app/composables/useDashboardSummary.ts` | Dashboard | Keep | |
| 4 | `server/api/dashboard/summary.get.ts` | Dashboard | Keep | |
| 5 | `DashboardService.getSummary` | Dashboard | Refactor | Đưa dòng phòng vào `computeOccupancy` sau cờ |
| 6 | `DashboardRepository.getSummary` (đoạn đếm phòng `:156-176`) | Dashboard | Refactor | Chỉ trả dòng |
| 7 | RPC `dashboard_source_snapshot` | Dashboard | Keep | Không đổi trong PR 04 |
| 8 | `getReportingScope` | Dashboard | Keep | shared |
| 9 | Cache Dashboard (`TtlCache`, 20 giây) | Dashboard | Keep | |
| 10 | `app/pages/dashboard/buildings/[id]/index.vue` | Building Detail | Refactor | Truyền occupancy vào hero |
| 11 | `BuildingDetailHero.vue` | Building Detail | Refactor | Bỏ `?? 0` |
| 12 | `useBuildingDetail.ts` | Building Detail | Keep | |
| 13 | `server/api/buildings/[id].get.ts` | Building Detail | Wrap | `getBuilding` |
| 14 | `server/api/buildings/index.get.ts` | Building Detail | Wrap | `listBuildings` |
| 15 | `BuildingService.get`/`list` | Building Detail | Wrap | |
| 16 | `BuildingRepository.findByIdentifier`/`findAll` | Building Detail | Keep | |
| 17 | `server/api/rooms/index.get.ts` | Building Detail | Wrap | `listRooms` |
| 18 | `server/api/rooms/[id].get.ts` | Building Detail | Wrap | `getRoom` |
| 19 | `RoomService.list`/`get` | Building Detail | Wrap | |
| 20 | `RoomRepository.findAll`/`listByBuilding` | Building Detail | Keep | |
| 21 | `server/api/buildings/[id]/rooms/[room].get.ts` | Building Detail | Keep | |
| 22 | Endpoint readiness, contract-profile, building-services | Building Detail | Keep | |
| 23 | `assertBuildingScope`, `getVisibleBuildingIds` | Building Detail | Keep | shared |
| 24 | `server/domains/property/index.ts` | Building Detail, Dashboard | New | |
| 25 | `server/domains/property/rules.ts` (`computeOccupancy`, `sumOccupancy`) | Building Detail, Dashboard | New | |
| 26 | Use case `getBuildingSummary` | Building Detail | New | |
| 27 | `GET /api/buildings/[id]/summary` | Building Detail | New | |
| 28 | Composable summary | Building Detail | New | |
| 29 | `app/types/property.ts` | Building Detail | New | |
| 30 | `app/utils/mappers/property.ts` | Building Detail | New | |
| 31 | Cờ `propertySummaryV2` | Building Detail, Dashboard | New | |
| 32 | `server/api/ai/chat.post.ts` + `streamAiChat` | Trợ lý | Keep | |
| 33 | `server/utils/ai-runtime.ts` (cờ, chính sách tool) | Trợ lý | Keep | |
| 34 | Rate limit và quota (`server/services/ai/rate-limit.ts`, `provider-controls.ts`) | Trợ lý | Keep | MM-G07 làm sau |
| 35 | Tool `get_user_context` | Trợ lý | Keep | |
| 36 | Tool `list_buildings` (`AiBuildingService`) | Trợ lý | Refactor | Qua Property ở PR 07 |
| 37 | Tool `get_meter_status` | Trợ lý | Wrap | utilities |
| 38 | Tool `get_billing_period_overview` | Trợ lý | Wrap | billing |
| 39 | Tool `calculate_billing_draft` | Trợ lý | Wrap | billing |
| 40–48 | Chín tool `plan_*` | Trợ lý | Keep | Ngoài pilot (MM-05B) |

| Loại | Số lượng |
|---|---|
| Keep | 26 |
| Wrap | 9 |
| Refactor | 5 |
| New | 8 |
| Tổng | 48 |

## 6. Quota và chi phí đang cấu hình trong source

| Hạng mục | Giá trị mặc định | Nguồn |
|---|---|---|
| Rate limit chat mỗi người dùng | 20 request / 60 giây | `nuxt.config.ts:78`, `:80`; `server/utils/ai-runtime.ts:51`, `:53`; áp ở `server/services/ai/rate-limit.ts:17` |
| Rate limit thao tác AI | 30 / 60 giây | `nuxt.config.ts:79`; `ai-runtime.ts:52` |
| Hạn mức provider toàn hệ thống | 40 request/ngày | `nuxt.config.ts:87`; `ai-runtime.ts:56`; `server/services/ai/chat.ts:244-249` |
| Circuit breaker | 5 lỗi, nghỉ 60 giây | `nuxt.config.ts:83-84`; `ai-runtime.ts:54-55` |
| Timeout provider | 120.000 ms trong `nuxt.config.ts:77` (resolver giới hạn 1.000–120.000, mặc định dự phòng 30.000) | `ai-runtime.ts:50` |
| Số bước và token | 8 bước, 1.200 output token | `nuxt.config.ts:66-67`; `server/services/ai/chat.ts:276` |
| Ngữ cảnh | 20 tin nhắn, 12.000 ký tự | `nuxt.config.ts:85-86` |
| Model | `nvidia/nemotron-3-super-120b-a12b:free`, dự phòng `google/gemma-4-31b-it:free`; chặn model trả phí ở primary trừ khi `aiAllowPaidPrimary` | `nuxt.config.ts:63-65` |
| OCR CCCD | tắt mặc định; 20 lần/ngày toàn hệ thống, 10 lần/người/ngày, ngân sách 1.000.000 micro USD (1 USD)/ngày, giữ chỗ 20.000 micro USD (0,02 USD)/lần, timeout 30 giây | `nuxt.config.ts:92-102`; `server/utils/tenant-vision-runtime.ts:38-49` |
| Đơn giá OCR | `nuxt.config.ts` đặt 100.000 / 500.000 micro USD mỗi triệu token vào/ra; resolver dùng mặc định 0 khi thiếu | `nuxt.config.ts:100-101`; `tenant-vision-runtime.ts:46-47` |
| Cache Dashboard | 20 giây, tối đa 250 mục, trong bộ nhớ từng instance | `server/services/dashboard/index.ts:19-20` |
| Giới hạn xung đột danh tính | 10 lần / 900 giây | `nuxt.config.ts:81-82` |

Chưa có trong source: hạn mức 15 request/phút toàn hệ thống và trần tháng OCR mà brief §7.2–7.3 đề xuất.

**Chờ DEC-09 (Ops xác minh):** giá trị thật của các biến `NUXT_AI_*` trên production (cờ bật, quota,
timeout), plan và usage của provider, đơn giá model OCR thực tế, trần tháng, điều kiện xử lý CCCD. Tất cả `PENDING`.

**Cơ chế cờ cho `propertySummaryV2`:** cờ công khai trong `runtimeConfig.public` theo mẫu
`billingAutoIssueEnabled: process.env.NUXT_PUBLIC_BILLING_AUTO_ISSUE_ENABLED === "true"` (`nuxt.config.ts:113-115`).
Ràng buộc chung của plan đã chốt `NUXT_PUBLIC_PROPERTY_SUMMARY_V2 === "true"`, mặc định tắt.

## 7. Ánh xạ MM-G01–24

Task V2 theo [implementation-plan V2](../zeno-house-v2-optimization/implementation-plan.md), rủi ro theo
[risk-register](../zeno-house-v2-optimization/risk-register.md). Mục có task V2 chỉ được liên kết, tiến độ
cập nhật tại task gốc.

| Mã | Ánh xạ | Nơi theo dõi | Trạng thái |
|---|---|---|---|
| MM-G01 | mới | PR 01 (MM-00), PR 04 (MM-01 bật CI) | Mở; baseline ở §1 |
| MM-G02 | mới | Bản đồ writer §3 | Mở; 6/72 bảng đã kiểm writer trong source |
| MM-G03 | R-019 | V2 W5b-4 | Một phần: ma trận actor và file migration (chưa áp) có bằng chứng (PR 02); áp cloud còn mở |
| MM-G04 | liên quan R-003, S7 | V2 S7; phần chứng minh không ghi/gửi từ môi trường thử là mới (PR 02) | Một phần: guard DB đích và registry 180 route có test (PR 02); 110 route residual và DB riêng BLOCKED (DEC-08) |
| MM-G05 | R-001, R-002, R-005, R-006, R-007 | V2 P04-2, P05-1, P05-2 | Mở |
| MM-G06 | mới | PR 07 (MM-05A) | Một phần (PR 07): `tools.ts` và `AiBuildingService` đi qua facade `server/domains/{billing,operations,property,utilities}/index.ts`, bớt 3 dòng baseline (`ai` 42→39). Còn import sâu từ các file `ai` khác (planner, executor): thuộc MM-05B |
| MM-G07 | mới | PR 07 | Một phần (PR 07): quota theo từng lần gọi provider (toàn hệ thống theo đồng hồ DB, theo phút và theo người dùng/ngày), circuit theo provider, file migration `20261222090000` chưa áp (PENDING). Giá trị thật và đối soát số request provider BLOCKED (DEC-08) |
| MM-G08 | P02-4 (R-012) | V2 P02-4 | Mở; OCR tắt mặc định |
| MM-G09 | P09-4 (R-014) | V2 P09-4 | Một phần: công cụ và telemetry (PR 03); số thật BLOCKED (§10) |
| MM-G10 | mới, liên quan P09-3 | PR 08 | Mở |
| MM-G11 | ⊃ P07-2 (R-011) | V2 P07-2 | Một phần: A→B→A và thu hồi roommate có bằng chứng Playwright 19/12/2026; thiết bị thật còn mở; PR 02 thêm xóa dữ liệu riêng khi logout và đổi người dùng, có test |
| MM-G12 | mới (DEC-07) | Chủ sản phẩm | Mở |
| MM-G13 | R-015 | V2 Phase 00 | Mở |
| MM-G14 | liên quan P09-4 | PR 03, PR 05 | Một phần: budget có test (PR 03; PR 05 giữ `dashboard.summary` 4, `buildings.summary` 4 và 6 khi bật Finance, `invoices.listOverdue` 3); so trên DB thật BLOCKED |
| MM-G15 | R-013 | Đã đóng (S6, P10-3 restore drill 18/12/2026) | Đóng |
| MM-G16 | mới | Bundle `offsite-backup` | Một phần: manifest v2 và digest có test (PR 02); backup và drill thật PENDING sau merge |
| MM-G17 | mới | PR 08 | Một phần: phương pháp (PR 03, §10); số PR 08 |
| MM-G18 | liên quan P10-3 | V2 P10-3; phần Storage và quyền tải file là mới | Một phần: ma trận tải file và `SIGNED_URL_TTL` có test (PR 02); khôi phục Storage đầu cuối BLOCKED (DEC-08) |
| MM-G19 | R-021 | V2 W5b-4; đóng bằng test parity ở PR 04 | Mở |
| MM-G20 | mới | PR 05 | Một phần: D1–D4 đã lật thành test thường (PR 05); vòng lặp tòa × hóa đơn đã bỏ, đếm quá hạn là một lượt O(n) riêng (không gộp vào một vòng). D2 chỉ đúng qua `dashboard_source_snapshot_v2` (cờ, migration chưa áp, PENDING). Payload thật BLOCKED (DEC-08) |
| MM-G21 | R-022 | V2 W5b-4 | Mở |
| MM-G22 | liên quan R-009, P06-1 | PR 07; phần AI là mới | Một phần (PR 07): câu trả lời xác định dùng phạm vi báo cáo của Dashboard (`getReportingScope`) và nói rõ phạm vi ("Toàn bộ N tòa trong phạm vi của bạn"). `get_user_context` vẫn dùng `getAssignedBuildingIds`; hợp nhất ba cách lấy phạm vi còn mở (§2.2, §2.3) |
| MM-G23 | mới | PR 07 | Một phần (PR 07): danh sách tòa phân trang qua facade Property (`pageSize` 1–50, `total` chính xác, `hasMore`; `listAllBuildingRefs` đọc từng trang 1.000 dòng đến hết); `AiBuildingService.list` tối đa 50 (trước đó 100). Test >100 tòa PASS ở mức service; `server/repositories/ai/buildings.ts` đã xóa |
| MM-G24 | liên quan P08-1 | PR 05/07; phần đa instance là mới | Một phần: giới hạn trễ đã đo bằng test hai instance (PR 02); cache vẫn trong bộ nhớ (`server/services/dashboard/index.ts:22`); PR 05 hoãn tín hiệu phiên bản dữ liệu chia sẻ, xem [verification PR 05](./verification.md), còn lại cho PR 07 hoặc quyết định của chủ dự án |

## 8. Gán tạm

Theo Task 4 (`modules.mjs`), các file sau được gán tạm và cần chủ dự án xác nhận owner (DEC-05):

- `server/repositories/bulk-actions.ts` → property: một RPC ghi `rooms`, `tenants`, `contracts`.
- `server/services/inventory.ts`, `server/repositories/inventory.ts` → property: vật dụng bàn giao hợp đồng thuộc leasing.
- `server/services/search/**`, `server/repositories/search.ts`, `server/api/search/**` → operations.
  Bộ lọc `q` dùng chung (`listMatchIds`) đã chuyển ở PR 04 sang `server/utils/list-match.ts` và `server/repositories/list-match.ts` → shared.
- `server/api/audit/**`, `server/api/internal/audit/**` → identity-access (audit là shared).
- `server/services/access-requests.ts`, repository, `server/api/access-requests/**`, `server/api/auth/**` → identity-access.
- `server/services/tenant-portal/{password,onboarding}.ts`, `server/api/tenant/password.post.ts` → identity-access.
- `server/services/tenant-portal/{requests,operator-requests}.ts`, `server/repositories/tenant-portal/requests.ts`, `server/api/tenant/requests/**`, `server/api/tenant-support-requests/**` → tenancy.
- `server/services/tenant-portal/documents.ts`, `server/repositories/tenant-portal/documents.ts`, `server/api/tenant/documents/**` → documents.
- `server/repositories/tenant-portal/housing.ts` → tenancy (đọc hợp đồng/phòng).
- `server/services/billing/issue-and-pay.ts` → billing (gồm cả ghi thanh toán).
- `server/repositories/building-invoice-profiles.ts`, `building-invoice-email-settings.ts` → property.
- `server/services/building-services/**`, `server/services/service-catalog/**` → property.
- `server/services/qa-outbound.ts`, `server/repositories/qa-outbound.ts` → notifications.
- `server/api/internal/operations-report/auto-close.post.ts` → operations, nhưng gọi `server/services/billing/month-end-close.ts`.
- `server/routes/sitemap.xml.get.ts` → shared.

Bảng gán tạm ở §3.7: `building_invoice_email_settings`, `building_invoice_profiles`, `support_requests`,
`contract_inventory_items`.

## 9. Chưa rõ

| # | Câu hỏi | Owner |
|---|---|---|
| 1 | Trạng thái đã áp trên cloud của function, trigger, grant, RLS và cron trong §3–§4, gồm bản `bulk_master_data_action`/`contract_checkout_*` đang chạy (migration hay `sql-editor`) và sự tồn tại của `dashboard_source_snapshot`. `PENDING`: chưa có truy vấn catalog chỉ đọc được duyệt | Chủ dự án duyệt truy vấn; DB maintainer chạy |
| 2 | Số phòng `occupied` không có hợp đồng `active`, và số hợp đồng `active` trong phòng `available`/`archived`, trên dữ liệu thật | Chủ dự án duyệt truy vấn đếm chỉ đọc; Domain maintainer |
| 3 | Chu trình trong baseline là một nhóm liên thông mạnh gồm cả 11 module, nên kiểm tra chu trình còn thô cho đến khi nhóm này co lại: thêm hay gỡ một cạnh bên trong nhóm không đổi mục baseline. Giới hạn: mục cycle duy nhất phủ cả 11 module, nên hôm nay checker không phát hiện chu trình mới giữa các module đã có; chỉ deep import, unowned và unresolved thực sự bị chặn | Người triển khai MM-01 |
| 4 | Cả 179 mục baseline có `owner: "TBD"` | Chủ dự án và owner module sau DEC-05 |
| 5 | Thân `issue_period_invoices_legacy`, `issue_and_pay_legacy`, `reissue_invoice_with_audit_legacy` (đổi tên ở `20260806155944`) chưa phân giải được bản định nghĩa cụ thể, nên writer `billing_periods`/`invoice_payments` qua hai function này chưa xác định dòng | Billing maintainer |
| 6 | Tool `calculate_billing_draft` (chế độ read) chạy `applyDue`, ghi `contracts`. Trợ lý chỉ đọc ở PR 07 có được gọi đường này không | AI/Billing maintainer, trước PR 07 |
| 7 | `totalRooms` của Building Detail (`rooms(count)`, `app/utils/mappers/buildings.ts:31`) và `total` của Dashboard đều đếm phòng `archived`, khác `RoomRepository`. Ảnh hưởng parity (Review Focus 3) | Người triển khai PR 04 |
| 8 | Ba cách lấy phạm vi tòa: `get_user_context` dùng `getAssignedBuildingIds`, `list_buildings` dùng `getVisibleBuildingIds`, Dashboard dùng `getReportingScope` | Owner MM-G22 |
| 9 | `ContractRepository.insert` (`server/repositories/contracts/index.ts:277`) và `createWithHandover` không có caller TS | Leasing maintainer |
| 10 | `GET /api/rooms?building_id=` ngoài phạm vi trả danh sách rỗng, còn `GET /api/buildings/[id]` trả 404 (Review Focus 4 cho endpoint summary) | Người triển khai PR 04 |
| 11 | Danh sách 72 bảng lấy từ `app/types/database.types.ts`, có thể lệch schema cloud hiện tại | DB maintainer (`PENDING`) |
| 12 | Owner của các bảng checkout chứa tiền (`contract_checkout_refunds`, `contract_checkout_sources`, `contract_checkout_statements`): leasing theo `modules.mjs`, có thể là finance | Chủ dự án (DEC-05) |

## 10. Baseline hiệu năng (MM-03)

Nguồn: PR 03 (`feat/mm-03-fixtures-telemetry`). Số round-trip lấy từ test mock (V3), không phải DB thật. Mọi cột
thời gian và egress là `BLOCKED (DEC-08)`: chưa có DB và runtime tách biệt, và brief cấm chạy đo trên DB dùng chung.
Không có số nào dưới đây là số production.

| Route | p50 | p95 | p99 | cold | round-trip (`QUERY_BUDGET`) | bytes | egress |
|---|---|---|---|---|---|---|---|
| Dashboard `GET /api/dashboard/summary` | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | 4 | BLOCKED (DEC-08); snapshot RPC mock ở dưới | BLOCKED (DEC-08) |
| Building Detail `GET /api/buildings/:id` | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | 3 | BLOCKED (DEC-08) | BLOCKED (DEC-08) |
| Building Detail `GET /api/buildings/:id/summary` | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | 4 | BLOCKED (DEC-08) | BLOCKED (DEC-08) |
| Building Detail `GET /api/rooms?building_id=` | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | 5 | BLOCKED (DEC-08) | BLOCKED (DEC-08) |
| Danh sách công nợ `GET /api/invoices?status=overdue` | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | BLOCKED (DEC-08) | 3 | BLOCKED (DEC-08) | BLOCKED (DEC-08) |

- Round-trip giống nhau ở BI, S, M, L (không có N+1; `tests/server/performance/budgets.ts`, ratchet chỉ giảm). Đếm theo đường mã trên fake Supabase không lọc, nên không phản ánh khối lượng dữ liệu thật. Budget là số đo hiện tại, không phải mục tiêu.
- `[mm03-snapshot-bytes] S=561419 M=2787131 L=8340553`: kích thước JSON snapshot Dashboard từ dữ liệu mock, không phải egress. Đầu vào cho MM-G20 và MM-G17.
- `[mm05-snapshot-bytes] v1 S=285524 M=1417151 L=4240603 v2 S=382859 M=1806491 L=5662153`: kích thước JSON snapshot Dashboard chiếu từ fixture S/M/L cho năm hiện tại 2026 (v1 là kỳ và hóa đơn của năm; v2 thêm nợ năm trước mang sang, `invoice_charges: []`). Chỉ phản ánh các dòng thêm của v2, KHÔNG phải bằng chứng payload: dòng fixture đã có dạng 7 khóa nên số này không thể hiện phần v2 tiết kiệm khi bỏ `to_jsonb(i)` và đối tượng `billing_periods` lồng. Payload thật BLOCKED (DEC-08). Khác với dòng `[mm03-snapshot-bytes]` ở trên (kích thước hóa đơn khác), không so trực tiếp.
- Lệnh cần chạy khi có môi trường tách biệt (đặt `NUXT_API_PERF_SAMPLE_RATE=1`, `MEASURE_COOKIE`, `MEASURE_DENY_HOSTS`):
  `npm run perf:measure -- run --base-url <url> --routes routes.json --i-confirm-isolated-environment` (thêm `--allow-host <host>` nếu host khác localhost), sau đó `npm run perf:measure -- summarize --log perf.log` để lấy p50/p95/p99, 5xx, 429 và cold start. Hướng dẫn và mẫu `routes.json`: `docs/development/testing.md`.
- Trình duyệt: `npx playwright test --project=qa mm03-perf-timing` (PENDING owner), xuất `mm03-perf.json`.
- Phương pháp egress (design §13.3), ba số tách nhau: (1) byte response ứng dụng (`responseBytes` của telemetry), (2) byte DB→ứng dụng (kích thước JSON kết quả RPC/PostgREST: test mock S/M/L ở trên, và script trên môi trường tách biệt), (3) egress nhà cung cấp (bảng usage Supabase và Vercel theo ngày, đối chiếu với tổng hai số trên). Số (3) chỉ ghi ở PR 08, BLOCKED (DEC-08).

## 11. Cập nhật PR 07 (MM-05A)

- Số dòng baseline ranh giới: 173 → 170 sau Task 39 (`ai` 42 → 39); `check:boundaries --report` hiện báo 169 cạnh `deep-import` cộng 1 chu trình. Các con số ở §1 là số lúc lập baseline (20/12/2026), không sửa.
- Tool `calculate_billing_draft` chuyển từ `read` sang `plan` (§3 AI) vì nó áp điều khoản hợp đồng đến hạn (ghi `contracts`).
- `list_buildings` phân trang qua facade Property; `AiBuildingService.list` tối đa 50 tòa (trước đó 100), nên danh sách làm rõ của planner ngắn hơn.
- Facade Property có thêm export `listBuildingRefMatches` ngoài `listBuildingRefs`, `listAllBuildingRefs`, `resolveBuildingRef`: trả cùng trang nhưng có `address` và `updatedAt` cho planner MM-05B. Câu trả lời không dùng nó.

## 12. Cập nhật PR 08 (MM-07/08)

- Công cụ có trong repo: `npm run perf:load` (`plan` là dry-run không mạng; `run` chỉ GET, sau guard đích và guard DB ref), `npm run perf:cost` (mô hình chi phí từ giả định, có nhãn nguồn) và guard dùng chung `scripts/perf/guard.mjs`.
- **Số thật vẫn BLOCKED (DEC-08):** không có lần chạy tải hay đo nào; với `PERF_PRODUCTION_DB_REF` đặt đúng ref production, cấu hình hôm nay bị guard từ chối vì `NUXT_NONPROD_DB_REF` là project ref production. Guard chỉ so giá trị trong môi trường của runner, không thấy DB thật của app đích. Usage và giá nhà cung cấp, egress cached: PENDING (DEC-09).
- Dự toán fixture M từ giả định (không phải số đo): egress không cache 62,4 GB/tháng (1248% của 5 GB) dưới giả định giữ chỗ 20.000 request/ngày.
- Mẫu: [capacity-report](./capacity-report.md) và [rollout-decision](./rollout-decision.md); bằng chứng ở [verification PR 08](./verification.md).
- MM-G10: công cụ có, chưa có số. MM-G17: phương pháp (PR 03) và mô hình chi phí (PR 08) có; số BLOCKED/PENDING.

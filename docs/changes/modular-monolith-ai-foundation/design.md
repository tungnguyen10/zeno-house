---
type: Design
title: "Modular Monolith AI foundation"
status: draft
tags: [architecture, ai, performance, security, design]
---

# Thiết kế: Modular Monolith tăng dần, AI-ready, free-first

Ngày lập: **20/12/2026**. Nguồn yêu cầu: [brief kỹ thuật 2.1](./brief.md) (19/12/2026) do chủ dự án
cung cấp, lưu nguyên văn trong bundle này. Các mục "brief §x" bên dưới trỏ tới file đó. Đối chiếu với source tại `9330aab2` (develop, sau mốc `4e3c8c4a` của brief 26 commit).
Trạng thái: **đã duyệt 20/12/2026**.

## 1. Mục đích và lý do

Zeno House đang là một app Nuxt 4/Nitro với một PostgreSQL trên Supabase. Logic nghiệp vụ nằm trong
`server/services/**` và `server/repositories/**`, nhưng chưa có ranh giới module: một service gọi thẳng
repository hoặc service của domain khác. Ví dụ `repositories/buildings` được khoảng 20 nhóm service
import; `services/billing/payments.ts` gọi `operations-report/cache`; `services/ai/tools.ts` gọi thẳng
`MeterReadingService`, `BillingPeriodService`, `BillingDraftService`. Hệ quả cụ thể đã thấy:

- Một chỉ số có nhiều định nghĩa. Dashboard đếm phòng theo `room.status` trong
  `server/repositories/dashboard/index.ts`, Building Detail truyền thiếu `occupiedRooms` nên
  `BuildingDetailHero.vue` hiện `0` (R-021).
- Khó chứng minh quyền: mỗi đường đi (API, AI tool, worker) tự kiểm tra lại scope.
- AI không có điểm vào ổn định để gọi cùng quy tắc với UI.

Mục tiêu là chuyển **từng nghiệp vụ** sang module có chủ sở hữu dữ liệu rõ ràng, để UI, AI và worker
gọi cùng một use case công khai, mà không viết lại hệ thống và không đổi nền tảng.

**Phép thử đầu tiên** (brief §1): chủ nhà thấy 14/16 phòng đang thuê trên Dashboard, mở đúng tòa,
hỏi trợ lý và nhận cùng kết quả tại cùng thời điểm; bấm khoản nợ tháng 10 từ Dashboard tháng 12 thì
đến đúng hóa đơn tháng 10; khi hết quota AI, hai thao tác này vẫn hoạt động.

## 2. Mục tiêu, ngoài phạm vi, phản mục tiêu

**Mục tiêu**

- Có ranh giới module được CI thực thi: vi phạm mới bị chặn, vi phạm cũ nằm trong baseline có owner,
  lý do và hạn gỡ, và baseline chỉ được phép co lại.
- Kiểm kê MM-00 đầy đủ: use case → actor → route/tool/job → service → repository → RPC/bảng/Storage
  → owner → test → rủi ro; bản đồ writer cho mọi bảng nghiệp vụ.
- Pilot Property (MM-01/04A): một định nghĩa occupancy, một `getBuildingSummary` dùng chung cho
  Dashboard, Building Detail và (sau đó) trợ lý.
- Mọi mục MM-G01–24 có trạng thái và nơi theo dõi duy nhất.

**Ngoài phạm vi trong thiết kế này** (vẫn nằm trong lộ trình, thiết kế chi tiết sau khi có MM-00)

- Chuyển Tenancy, Leasing, Documents, Utilities, Billing, Finance, Operations, Notifications (MM-04B–D).
- AI preview/xác nhận lệnh ghi (MM-05B), OCR CCCD, thử tải (MM-07), rollout (MM-08).
- Áp bố cục visual mới theo prototype (PR 06): chờ DEC-11.

**Phản mục tiêu** (kỹ thuật chạy được nhưng vẫn là thất bại)

- Di chuyển hàng loạt file làm vỡ `git blame` và xung đột nhánh V2 đang chạy.
- Facade chỉ chuyển tiếp mà caller vẫn đi vòng qua service cũ, tức là có thêm một lớp mà không có
  ranh giới thật.
- Hai đường ghi song song để "so sánh"; hai checklist thực thi cho cùng một task.
- Biến lỗi tải hoặc thiếu quyền thành số 0; cộng trung bình các tỷ lệ.
- Bất kỳ thay đổi DB cloud, bật AI production, mua dịch vụ hay cài dependency mà chưa được duyệt riêng.

## 3. Ràng buộc

- `AGENTS.md`: luồng chuẩn page → composable → server API → service → repository → Supabase; DTO trong
  `app/types/**`, mapper trong `app/utils/mappers/**`, Zod trong `app/utils/validators/**`; không sửa
  `app/types/database.types.ts`; không cài dependency khi chưa duyệt; không tạo `docs/superpowers/specs`.
- Một nguồn tài liệu OKF `docs/**`; một checklist thực thi cho mỗi task (xem §9).
- DB dev/prod coi như dùng chung (brief §6.1): MM-00 chỉ đọc; không mutation thử, load test, gửi push/email
  thật trên DB dùng chung.
- Free-first (DEC-02): không thêm dịch vụ trả phí; Claude OCR là ngoại lệ duy nhất và vẫn tắt.
- Nitro tự import `server/utils/**`; Nuxt tự import `composables/**`. Đây là hạ tầng dùng chung, không
  phải module nghiệp vụ.

## 4. Các cách đã cân nhắc

| Cách | Mô tả | Đánh đổi | Kết quả |
|---|---|---|---|
| 1. Facade trước, kiểm tra bằng script tự viết | Thêm `server/domains/<tên>/index.ts` làm cổng công khai, ban đầu gọi service cũ. Chuyển caller dần. `scripts/check-module-boundaries.mjs` theo kiểu `check-error-patterns.mjs`, có baseline vi phạm cũ | Diff nhỏ, rollback dễ, không cần dependency. Có giai đoạn tồn tại hai lớp; script cần tự viết phần phân giải import và phát hiện vòng | **Chủ dự án chọn 20/12/2026** |
| 2. Di chuyển file vào module ngay | Chuyển `services/repositories` vào `server/domains/<tên>/{service,repository}` | Cấu trúc sạch ngay nhưng diff lớn trên 531 file server, sửa hàng trăm import, xung đột nhánh V2, trái brief §3 "giữ API cũ" | Loại |
| 3. Facade + `dependency-cruiser`/`eslint-plugin-boundaries` | Như cách 1 nhưng dùng công cụ có sẵn | Đồ thị đầy đủ, ít code; phải cài devDependency (cần duyệt), cấu hình baseline khó | Để dự phòng nếu script phình to |

## 5. Cấu trúc module và quy ước

### 5.1. Danh sách module và đường dẫn sở hữu

Module theo bảng phân công của brief §3: `identity-access`, `property`, `tenancy`, `leasing`,
`utilities`, `billing`, `finance`, `operations`, `documents`, `notifications`. Kênh điều phối: `ai`.
`dashboard` và `operations-report` thuộc `operations`, là read model tổng hợp (brief §3: Operations
sở hữu `getPortfolioSummary`, "dùng read model được duyệt") *(quyết định của người viết)*.
Hạ tầng dùng chung (`shared`): `server/utils/**`, `server/plugins/**`, `server/middleware/**`,
`app/types/**`, `app/utils/{validators,mappers,constants}/**`.

Mỗi module khai báo **các đường dẫn cũ nó sở hữu** trong một file cấu hình duy nhất
`scripts/module-boundaries/modules.mjs`, ví dụ:

```js
export const modules = {
  property: {
    entry: 'server/domains/property/index.ts',
    owns: [
      'server/domains/property/**',
      'server/services/buildings/**', 'server/services/rooms/**',
      'server/repositories/buildings/**', 'server/repositories/rooms/**',
    ],
  },
  // ... các module khác do MM-00 điền
}
```

MM-00 gán **mọi** file trong `server/services/**`, `server/repositories/**`, `server/tasks/**`,
`server/api/**` cho đúng một module hoặc `shared`. File chưa gán được thì ghi vào `baseline.md`
mục "chưa phân giải" và checker báo là `UNOWNED`.

### 5.2. Quy tắc import

Một file thuộc module A chỉ được import:

1. File cũng thuộc module A.
2. Điểm vào công khai `server/domains/<B>/index.ts` của module B. Không import sâu vào bên trong B.
3. `shared`.

`server/api/**` là adapter HTTP: được import điểm vào công khai của mọi module và các service của
module sở hữu route đó. Khi một route đã chuyển sang facade, nó chỉ được gọi facade (§6.4).
Không gọi HTTP giữa các module trong cùng tiến trình.

### 5.3. Hình dạng điểm vào công khai

- File `index.ts` export các hàm use case có tên, không export repository, không export Supabase client.
- Chữ ký giữ đúng quy ước service hiện có: `(event: H3Event, user: AuthUser, input)`, kiểm tra
  capability và scope **bên trong** use case. Caller (API, AI tool, worker) không tự kiểm tra thay.
- Input validate bằng Zod ở `app/utils/validators/**`; output là DTO trong `app/types/**`.
- Lúc đầu, use case chỉ chuyển tiếp sang service cũ (Wrap). Logic chỉ được chuyển vào module khi có
  characterization test giữ hành vi.
- Quy tắc tính toán thuần (như occupancy) đặt ở `server/domains/<tên>/rules.ts`, theo mẫu
  `server/services/billing/rules.ts`, để test không cần mock DB.

## 6. Kiểm tra ranh giới (MM-01)

### 6.1. Script

`scripts/check-module-boundaries.mjs`, chạy bằng `npm run check:boundaries`, thêm vào CI cạnh
`check:patterns`. Không dùng dependency mới, chỉ Node và `typescript` có sẵn trong devDependencies
(dùng `ts.preProcessFile` hoặc scanner để lấy specifier, không cần typecheck).

Script phải phân giải:

- import tương đối, alias `~/` và `@/` (→ `app/`), `~~/` (→ gốc repo), `#imports`, `#supabase/server`
  (coi là `shared`);
- `import type`, `export ... from`, `import()` động. Import type-only vẫn tính là cạnh, nhưng gắn nhãn
  `type` trong báo cáo;
- đường dẫn thư mục → `index.ts`.

Specifier không phân giải được thì báo `UNRESOLVED`, không bỏ qua. Auto-import của Nitro/Nuxt chỉ
đến `shared` nên không tạo cạnh liên module. Script ghi điều này vào báo cáo để reviewer biết giới hạn.

### 6.2. Đầu ra

- **Chế độ kiểm tra** (mặc định, cho CI): fail nếu có cạnh vi phạm không nằm trong baseline, có file
  `UNOWNED` hoặc `UNRESOLVED` mới, có vòng phụ thuộc mới ở cấp module, **hoặc có mục baseline không
  còn xảy ra**. Mục cuối là cơ chế ratchet: sửa xong vi phạm thì phải xoá dòng baseline.
  Giới hạn hiện tại: mục `cycle` duy nhất trong baseline gồm cả 11 module, nên hôm nay kiểm tra chu trình
  không phát hiện chu trình mới giữa các module đã có; chỉ deep import, `UNOWNED` và `UNRESOLVED` thực sự bị chặn.
  Mỗi dòng lỗi kèm gợi ý sửa (khai báo `owns`/`apiRoots`, import điểm vào công khai, xoá dòng stale, trường thiếu).
- **Chế độ báo cáo** (`--report`): in ma trận module × module, số cạnh hợp lệ/vi phạm/chưa phân giải
  và danh sách chu trình. MM-00 dùng chính đầu ra này cho biểu đồ phụ thuộc, nên chỉ số "Phụ thuộc"
  trong brief §11 có một mẫu số duy nhất.

### 6.3. Baseline

`scripts/module-boundaries/baseline.json`. Mỗi mục gồm `from`, `to`, `kind`
(`deep-import`|`cycle`|`unowned`), `owner`, `reason`, `removeBy` (mã PR/MM hoặc ngày). Mục không đủ
trường thì checker fail. Baseline ban đầu sinh ra một lần từ chế độ báo cáo ở commit kiểm kê; sau đó chỉ
được sửa tay để xoá dòng, hoặc thêm dòng kèm lý do được duyệt trong PR. `--write-baseline` gộp theo khoá
(`kind|from|to`): mục đã có giữ `owner`, `reason`, `removeBy`; chỉ khoá mới nhận giá trị `TBD`; khoá không
còn xảy ra bị bỏ.

### 6.4. Cờ chuyển caller

Khi caller chuyển sang facade, đường cũ vẫn giữ đến MM-09. Không có cờ runtime cho việc gọi facade
(facade chỉ chuyển tiếp, cùng một đường ghi). Cờ runtime chỉ dùng khi hành vi thay đổi, như occupancy
mới hay Building Detail summary, theo §7.4.

## 7. Pilot Property (PR 04 · MM-01/04A)

### 7.1. Điểm vào

`server/domains/property/index.ts`:

| Use case | Ban đầu | Caller chuyển trong PR 04 |
|---|---|---|
| `listBuildings`, `getBuilding` | Wrap `BuildingService.list/get` | `server/api/buildings/index.get.ts`, `[id].get.ts` (`AiBuildingService` dùng DTO AI riêng, chuyển ở PR 07) |
| `listRooms`, `getRoom` | Wrap `RoomService.list/get` | `server/api/rooms/index.get.ts`, `[id].get.ts` |
| `getBuildingSummary(event, user, { buildingId })` | **New** | Building Detail (endpoint mới) |
| `computeOccupancy`, `sumOccupancy` (re-export từ `rules.ts`) | **New**, thuần | Dashboard (`operations`) |

Lệnh ghi Property (create/update/remove/bulk, QA clone, settings) giữ nguyên đường cũ trong PR 04
và được ghi vào baseline với `removeBy: MM-04A-write`.

### 7.2. Quy tắc occupancy

`server/domains/property/rules.ts` export `computeOccupancy(rooms)` và `sumOccupancy(list)`:

- `total` = mọi phòng hợp lệ của tòa (gồm bảo trì); `occupied`, `available`, `maintenance` theo
  `room.status`; trạng thái khác vào `other` và trả cờ cảnh báo dữ liệu.
- `rate = occupied / total`, hoặc `null` khi `total = 0`. Nhiều tòa: cộng tử số và mẫu số trước khi chia.
- Không đếm roommate thành phòng. Không sửa dữ liệu lệch khi đọc.
- Đây là quy ước pilot theo mockup; mẫu số cuối cùng chờ DEC-11.

- Phòng `archived` (xoá mềm, `server/services/rooms/index.ts`) **bị loại khỏi tập phòng hợp lệ**, không
  vào `total` lẫn `other`. `RoomRepository` đã loại sẵn; RPC `dashboard_source_snapshot` thì trả cả phòng
  archived, và đoạn đếm Dashboard hiện tính chúng vào `total` mà không vào nhóm nào. Đây là lỗi hiện tại,
  được sửa bằng cách lọc trong `computeOccupancy`, không đổi SQL. Nếu có tòa đang có phòng archived thì số
  Dashboard sẽ đổi; PR 04 ghi lại chênh lệch trước/sau trong `verification.md` *(quyết định của người viết)*.

Dashboard giữ **một** lần gọi RPC `dashboard_source_snapshot` (một snapshot, không thêm round trip).
Service Dashboard đưa dòng phòng từ snapshot vào `computeOccupancy` qua điểm vào công khai của Property,
thay cho đoạn đếm `room.status` trong `server/repositories/dashboard/index.ts` (dòng ~156–174).
Repository Dashboard chỉ trả dòng, không đếm. Building Detail đọc phòng qua `RoomRepository`; hai bên
cùng quy tắc nên cùng kết quả trên cùng dữ liệu, và parity được kiểm bằng test.

**Câu hỏi MM-00 phải trả lời trước PR 04:** `room.status = 'occupied'` có luôn khớp với hợp đồng đang
hiệu lực không? Writer của `rooms.status` gồm repository rooms/buildings và các function SQL trong migration
checkout, quick-create, deposit-reconcile, create-building-with-rooms. MM-00 kiểm bằng đọc source và một
truy vấn đếm chỉ đọc (nếu được duyệt).

- **Khớp:** PR 04 dùng `room.status` như trên.
- **Lệch:** PR 04 vẫn chạy với `room.status` và **ghi lệch thành cảnh báo dữ liệu**, không sửa khi đọc.
  Nguồn chuẩn theo vòng đời hợp đồng (view/RPC mới) là một PR riêng có migration, cần duyệt DB riêng,
  vì §2 cấm thay đổi DB cloud trong pilot khi chưa duyệt *(quyết định của người viết)*.

`dashboard_source_snapshot` hiện chỉ được định nghĩa trong `supabase/sql-editor/phase-3-final-dashboard-billing-rpcs.sql`,
không có trong `supabase/migrations/`. MM-00 ghi nhận điều này vào bản đồ writer/RPC. PR 04 **không**
đổi RPC; việc đưa RPC vào migrations là task riêng khi PR 05 cần đổi snapshot (MM-G20).

### 7.3. Hợp đồng dữ liệu

Theo brief §5.2, với hai điều chỉnh cho PR 04:

- `finance` **không có** trong PR 04 (brief: "Không thay đổi tài chính"); thêm ở PR 05.
- `dataScope` lấy từ `data_scope` hiện có (mặc định `real`, QA chỉ admin, D-12). Tập tòa lấy qua
  `getVisibleBuildingIds`/`assertBuildingScope` trong `server/utils/scope.ts`; client chỉ thu hẹp phạm vi.

Kiểu đặt ở `app/types/property.ts` (`Occupancy`, `BuildingSummary`), mapper ở
`app/utils/mappers/property.ts`. Bốn trạng thái lỗi tải, thiếu quyền, rỗng và giá trị 0 là khác nhau:
`occupancy: null` nghĩa là chưa có dữ liệu, còn lỗi và thiếu quyền đi theo envelope `{ error }`.

### 7.4. UI tối thiểu trong PR 04

- Building Detail gọi `GET /api/buildings/[id]/summary` qua composable và truyền
  `occupancy` vào `BuildingDetailHero`. Khi `null` (chỉ xảy ra khi tòa chưa có phòng) thì hiện "—" kèm nhãn "Chưa có phòng", không hiện `0`.
  Khi tải summary lỗi thì hiện "— Không tải được", không bao giờ hiện `0`.
- Không đổi bố cục, màu, sidebar. Đây vẫn là thay đổi hiển thị nên tuân theo
  `.agents/skills/zeno-house/references/ui-polish-workflow.md` cho các trạng thái bị ảnh hưởng.
- Cờ runtime `propertySummaryV2` (mặc định bật ở dev, tắt ở prod cho đến khi V8): khi tắt,
  Building Detail giữ hành vi cũ, còn Dashboard dùng đoạn đếm cũ. Đặt ở cùng cơ chế flag hiện có
  (MM-00 xác định cơ chế cụ thể).

### 7.5. Nghiệm thu PR 04

- BI-01 phần Dashboard ↔ Building Detail: cùng 14/16, 1 trống, 1 bảo trì trên fixture Vĩnh Tân.
  Fixture là dữ liệu giả trong `tests/__fixtures__/property/` (dựng theo mẫu builder ở
  `tests/__fixtures__/billing/`), dùng cho unit và service test (V2/V3). Không seed vào DB dùng chung.
  Kiểm tra trên trình duyệt (V5/V7) chạy bằng harness Playwright có sẵn trên tòa QA, so sánh Dashboard với
  Detail trên số liệu thực của tòa đó, không đòi đúng 14/16. Phần trợ lý của BI-01 nghiệm thu ở PR 07.
- BI-03, BI-04, BI-05 ở phạm vi Property.
- Unit test cho `rules.ts`; service test cho scope (admin, owner, manager một tòa/nhiều tòa/không được
  gán, tenant bị từ chối); `check:boundaries` xanh.
- Baseline: PR 04 thêm facade; baseline Property chỉ giảm nhờ chuyển helper `list-match` sang
  `server/utils/list-match.ts` (shared). Các cạnh Property còn lại đổi `removeBy` sang mốc của module đích
  (`MM-04B` cho tenancy/leasing/documents, `MM-04C` cho utilities/billing/finance, `MM-04D` cho
  operations/notifications, còn lại `MM-09`), giữ `owner: "property"`.
- R-021 đóng khi parity Dashboard ↔ Detail có test.

## 8. MM-00: kiểm kê chỉ đọc (PR 01)

Đầu ra là `baseline.md` trong bundle này, ghi SHA và ngày. Không đổi code, migration, dữ liệu hay flag,
trừ script kiểm tra ranh giới chạy ở chế độ báo cáo (MM-00 viết script và cấu hình module, MM-01 bật
nó trong CI).

1. **Bảng use case** cho các đường trọng yếu brief §10 PR 01: Dashboard → RPC
   `dashboard_source_snapshot`; Building Detail → phòng; Assistant → từng tool trong
   `server/services/ai/tools.ts` (bật theo môi trường nào); bảng quyền theo actor. Ghi path:dòng cho mỗi
   cạnh quan trọng.
2. **Bản đồ writer**: với mỗi bảng nghiệp vụ, liệt kê mọi writer: repository TS, RPC/function SQL,
   trigger, cron, job. Nguồn là `supabase/migrations/**` và grep `.from('<bảng>').insert|update|upsert|delete`.
   Gán owner module. Ghi riêng "khai báo trong source" và "trạng thái đã áp trên cloud". Phần cloud là
   `PENDING` cho đến khi có truy vấn catalog chỉ đọc được duyệt.
3. **Biểu đồ phụ thuộc**: đầu ra `--report` của checker (§6.2).
4. **Phân loại** Keep / Wrap / Refactor / New cho từng thành phần trong các use case đã chọn; báo số
   lượng theo loại, không quy đổi ra tỷ lệ.
5. **Quota và chi phí**: liệt kê hạn mức đang cấu hình trong source (rate-limit AI, OCR 20/10/1 USD) và
   đánh dấu phần cần Ops xác minh (DEC-09).
6. **Bảng ánh xạ MM-G01–24 ↔ V2**: mỗi mục gắn R-xxx hoặc task V2 có sẵn, hoặc ghi "mới". Đã biết:
   G03 = R-019, G19 = R-021, G21 = R-022, G09 = P09-4, G08 = P02-4, G11 ⊃ P07-2 (đã có bằng chứng
   Playwright 19/12/2026), G15 đóng.
7. **Danh sách chưa rõ** kèm owner.

## 9. Tài liệu và checklist

- Bundle: `docs/changes/modular-monolith-ai-foundation/` gồm `index.md` (không frontmatter),
  `design.md` (file này), `baseline.md` (MM-00), `implementation-plan.md`, `verification.md`.
  Không tách riêng `proposal.md` và `architecture-design.md` như brief §11 gợi ý, vì bundle
  `e2e-qa-harness` gộp hai phần này vào `design.md` và cách gộp đó gọn hơn.
- `implementation-plan.md` của bundle này là checklist duy nhất cho task **MM mới**. Task đã có trong
  V2 (R-019, R-021, R-022, P09-4, P02-4, P07-x…) **không chép lại**: plan MM chỉ liên kết tới task V2,
  và tiến độ cập nhật tại task gốc trong `docs/changes/zeno-house-v2-optimization/implementation-plan.md`.
- Thêm bundle vào `docs/changes/index.md`. Chạy `npm run knowledge:check` mỗi lần sửa docs.

## 10. Lộ trình (thô, chi tiết hoá sau MM-00)

| PR | ID | Nội dung | Phụ thuộc |
|---|---|---|---|
| 01 | MM-00 | Kiểm kê §8, checker ở chế độ báo cáo, `modules.mjs`, `baseline.md` | — |
| 02 | MM-02 | Test quyền, thu hồi, QA, file, manifest; R-019 theo task V2 W5b-4 | 01 |
| 03 | MM-03 | Fixture BI (§5.3 brief), đo Dashboard/Detail/công nợ; dùng harness Playwright có sẵn cho phần trình duyệt | 01 |
| 04 | MM-01/04A | §6 + §7 | 01, câu hỏi §7.2 |
| 05 | MM-04A/06 | Overdue drill-down theo kỳ của hóa đơn, gom đếm một lượt (MM-G20), `finance` trong summary | 04, 03 |
| 06 | MM-04A UX | Bố cục đã duyệt | DEC-11 |
| 07 | MM-05A | Câu hỏi xác định qua facade, quota theo lần gọi (MM-G07), fallback | 04, 05 |
| 08 | MM-07/08 | Báo cáo tải pilot, chi phí, quyết định mở rộng | DEC-08 |
| sau | MM-04B–D, MM-05B, MM-09 | Thiết kế riêng từng đợt | kết quả pilot |

PR 02 và PR 03 có thể song song sau PR 01. Mức bằng chứng V1–V8 theo brief §11 và
`docs/architecture/project-standards.md`; mỗi PR ghi PASS/FAIL/BLOCKED/PENDING/N/A có lý do trong
`verification.md`.

## 11. Quyết định đã chốt

- 20/12/2026: phạm vi plan là A. Design bao trọn MM-00–09; plan thực thi chi tiết chỉ cho PR 01 và PR 04.
- 20/12/2026: cách 1. Facade trước, script kiểm tra tự viết, không di chuyển file.
- 20/12/2026, quyết định của người viết sau vòng đọc thử, chờ chủ dự án xác nhận: `dashboard` thuộc
  `operations`; phòng `archived` không tính vào occupancy; lệch `room.status` so với hợp đồng thì chỉ cảnh
  báo trong PR 04, còn nguồn chuẩn mới tách thành PR có migration; fixture BI là dữ liệu giả trong test.
- 20/12/2026: đổi thư mục facade từ `server/modules/<tên>/` sang `server/domains/<tên>/`, vì Nitro 2.13 tự nạp mọi file trong `server/modules/` như Nitro module lúc build (`scanModules` trong nitropack). Brief §3 vẫn ghi `server/modules`; quyết định này thay thế ví dụ đó.
- Kế thừa DEC-01–DEC-11 của brief; DEC-05 (vị trí thư mục, owner) chốt ở `server/domains/<tên>/`, owner
  cụ thể xác nhận sau MM-00.

## 12. Để lại cho người triển khai

- Cách parse import cụ thể trong checker (scanner TypeScript hay regex có test), miễn đạt §6.1 và có test
  cho từng loại specifier.
- Cách gán từng file cho module trong MM-00, miễn mỗi file có đúng một owner hoặc được ghi là chưa phân giải.
- Tên endpoint và composable cho summary, miễn theo quy ước API envelope và luồng chuẩn.
- Cơ chế cờ runtime cho `propertySummaryV2`, theo cơ chế flag mà MM-00 tìm thấy.

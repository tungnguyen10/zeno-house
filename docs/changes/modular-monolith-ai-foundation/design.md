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
- Áp bố cục visual mới theo prototype (PR 06): DEC-11 đã duyệt 23/12/2026, xem §13.6.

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
- Đây là quy ước pilot theo mockup; mẫu số cuối cùng đã duyệt 23/12/2026 (DEC-11, §13.6).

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
| 06 | MM-04A UX | Bố cục đã duyệt 23/12/2026 (§13.6) | DEC-11 đã duyệt |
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

## 13. Chi tiết các PR sau PR 04

Mỗi PR có một mục `13.<số PR>`. Task thực thi nằm trong [implementation-plan.md](./implementation-plan.md).
Quyết định ràng buộc của chủ dự án ngày 20/12/2026: PR 06 bị chặn bởi DEC-11; chưa có DB/runtime độc lập
(DEC-08) nên không chạy tải hay mutation thử trên DB dùng chung; migration chỉ viết file, không áp lên cloud,
không sinh lại `database.types.ts`.

## 13.2 PR 02 — MM-02: quyền, thu hồi, QA, file và manifest backup

### Phạm vi

| Gap | Việc PR 02 làm trong repo | Còn lại (trạng thái) | Liên kết |
|---|---|---|---|
| MM-G16 | Manifest phát hiện thiếu bảng, chép thiếu file, cùng số dòng khác nội dung, dữ liệu đổi trong lúc backup; thêm bucket bị sót | Chạy backup và drill thật sau merge: PENDING | bundle `offsite-backup` |
| MM-G04 | Môi trường ngoài production phải xác nhận DB đích trước khi cho ghi thử; registry chính sách ghi ngoài production cho mọi route ghi | Tách DB phát triển riêng: BLOCKED (DEC-08) | V2 S7 |
| MM-G11 | Xóa dữ liệu riêng phía client khi logout và khi đổi người dùng trên cùng thiết bị | Thiết bị thật, back/forward, hai tab, service worker cũ: PENDING | V2 P07-2 |
| MM-G03 | Ma trận actor ở tầng service; file migration thu hồi grant client, fixture SQL, truy vấn chụp grant | Đã áp migration và rút thời hạn token còn 900 giây trên cloud (31/12/2026) | V2 W5b-4 (R-019) |
| MM-G18 | Ma trận quyền tải file; trần thời hạn signed URL dùng một nguồn | Khôi phục Storage đầu cuối: BLOCKED (DEC-08) | V2 P10-3 |
| MM-G24 | Test hai instance: ghi ở A, đọc ở B, thu hồi quyền; ghi giới hạn trễ | Sửa cache dùng chung: PR 05/07 | V2 P08-1 |

### Ngoài phạm vi

- Áp migration, đổi grant hoặc cấu hình Auth trên cloud, sinh lại kiểu DB.
- Cache dùng chung giữa instance (Redis hay tương tự): cần dependency mới.
- Chuyển các service tự ký URL Storage (`server/services/tenants/index.ts`, `server/services/operations-report/expenses.ts`)
  về repository: ghi cho MM-04B và MM-04C. PR 02 chỉ cho chúng dùng chung hằng số thời hạn.
- Chặn mọi thao tác ghi trên tòa thật từ local. Đây là rủi ro còn lại đã ghi trong
  `docs/changes/local-production-write-guard/design.md`; PR 02 làm nó hiện rõ và không cho tăng thêm.
- Không có thay đổi hiển thị. Không cần quy trình UI polish.

### Phát hiện khi lập plan

Mỗi mục có test đỏ trước khi sửa trong plan.

1. Bucket `expense-receipts` (tạo ở `supabase/migrations/20260704000000_expense_receipts_and_export_categories.sql`,
   dùng ở `server/services/operations-report/expenses.ts:23`) không có trong `backup.yml` và `manifest.sql`.
   Test `backup-workflows` lấy tên bucket từ repository nên bỏ sót service tự gọi Storage.
2. `compareManifest` chấp nhận bảng chỉ có sau khi restore nếu bảng rỗng. Dump thiếu khối `auth.users` vẫn
   PASS vì stack Supabase mới tạo `auth.users` rỗng. `buildExpected` không dùng `counts` của production.
3. `buildExpected` chỉ báo lỗi khi bucket rỗng, nên chép 9/10 file vẫn PASS. Drill so file trong archive với
   chính số đã chép, không so với production.
4. Không có so nội dung ngoài ba tổng tiền. Tổng tiền đọc sau dump, nên dữ liệu đổi trong lúc backup gây FAIL
   không phân biệt được với lỗi thật.
5. `logout` chỉ gọi `clearNuxtData(isPortalDataKey)`. Dữ liệu `useAsyncData` nội bộ còn trong bộ nhớ.
   Nháp form `building-form:*`, `room-form:*`, `tenant-form:*`, `contract-form:*` trong localStorage không gắn
   người dùng. `zeno-ai-conversation-id` còn trong sessionStorage (server đã kiểm owner, nên chỉ rò mã).
6. Guard ngoài production chỉ dựa vào `deploymentEnv`. Máy local trỏ vào DB bất kỳ vẫn ghi được vào tòa QA.
7. Cache theo instance: báo cáo vận hành đã chốt giữ 300 giây (`CLOSED_REPORT_TTL_MS`), Dashboard 20 giây,
   danh mục dịch vụ 300 giây, kiểm tra tài khoản 15 giây. Phạm vi tòa được đọc lại mỗi request trước khi đọc
   cache, nên thu hồi gán tòa có hiệu lực ngay.

### Quy tắc và hợp đồng

**Manifest v2 (MM-G16).**
- Một danh sách bucket `BACKUP_BUCKETS` trong `scripts/backup/buckets.mjs` (sáu bucket). `backup.yml`,
  `manifest.sql` và `objects.sql` phải liệt kê đúng danh sách đó. Mọi bucket tạo trong migration phải có mặt.
- Thứ tự job: manifest trước dump (`manifest.before.json`), dump, manifest sau dump (`manifest.json`), chép
  Storage, đếm lại object sau khi chép (`objects-after-copy.json`), dựng manifest kỳ vọng.
- `manifest.sql` thêm `objectBytes` (tổng `metadata->>'size'` theo bucket) và `digests`: md5 nội dung theo thứ tự
  `id` cho `public.invoices`, `public.invoice_payments`, `public.contract_payments`, `public.contracts`,
  `public.tenants`; `auth.users` chỉ lấy `id, email, raw_app_meta_data` vì cột đăng nhập đổi liên tục. Đặt
  `timezone = 'UTC'` trong transaction chỉ đọc để định dạng thời gian ổn định.
- Thiếu bảng: khóa có trong `counts` production nhưng không có khối COPY trong dump, trừ `auth.schema_migrations`,
  làm job backup fail. Manifest ghi `tables` (danh sách bảng production). Drill chỉ chấp nhận bảng rỗng mới xuất
  hiện khi bảng đó không có trong `tables`.
- Chép thiếu: số file hoặc tổng byte đã chép nhỏ hơn `min(trước khi chép, sau khi chép)` của production làm job
  backup fail. Cửa sổ này cho phép upload hoặc xóa trong lúc chép.
- Đổi trong lúc backup: khóa `sums.*` hoặc `digests.*` khác nhau giữa trước và sau dump được ghi vào
  `changed`; job backup vẫn thành công vì dump là một snapshot nhất quán. Drill in `<khóa> CHANGED` và exit 1;
  người vận hành chạy drill trên archive khác.
- Log chỉ có tên khóa và PASS/FAIL/CHANGED, không có số. Archive cũ không có `version` vẫn so theo luật cũ.

**Xác nhận DB đích (MM-G04).** Ngoài production, mọi thao tác ghi đi qua guard tòa QA chỉ được phép khi
`NUXT_NONPROD_DB_REF` bằng mã project lấy từ `runtimeConfig.public.supabase.url`
(`https://<ref>.supabase.co`). Thiếu biến, sai mã hoặc URL không theo mẫu đó đều coi là không rõ DB và bị từ chối
(fail-closed, không gọi tra cứu QA). Production không đổi hành vi. Khi `deploymentEnv` là `production` mà
`process.env.VERCEL !== '1'`, server chỉ ghi một cảnh báo; chưa chặn vì chưa xác minh biến này có ở runtime
Vercel (PENDING).

**Registry ghi ngoài production (MM-G04).** `server/utils/nonprod-write-policy.ts` gán mỗi route ghi một chính
sách: `qa-guard`, `blocked-outside-production`, `own-account`, `worker-secret` hoặc `residual-real-write`.
Route mới không có chính sách làm test fail. Số mục `residual-real-write` chỉ được giảm.

**Dữ liệu riêng phía client (MM-G11).** Logout xóa toàn bộ dữ liệu Nuxt, mọi nháp form và mã hội thoại AI, giữ
tùy chọn thiết bị (giao diện, sidebar, gợi ý portal). Plugin phiên lưu `zeno.session-owner`; khi một người dùng
khác đăng nhập trên cùng thiết bị, dữ liệu riêng của người trước bị xóa. Phiên hết hạn rồi chính người đó đăng
nhập lại thì giữ nháp. Mọi khóa storage trong `app/**` phải được phân loại trong test.

**Thời hạn signed URL (MM-G18).** Một nguồn `SIGNED_URL_TTL` trong `server/utils/signed-url-policy.ts`; mọi lời gọi
`createSignedUrl` dùng hằng số này. Trần 600 giây, ảnh giấy tờ tùy thân 300 giây. URL đã cấp vẫn dùng được tới hết
hạn sau khi thu hồi quyền: đây là khoảng trễ đề xuất, chờ Security xác nhận (DEC-10).

**Migration R-019 (MM-G03), chỉ viết file.** Thu hồi mọi quyền trên bảng, view và sequence trong `public` khỏi
`anon` và `authenticated`; thu hồi `EXECUTE` trên hàm `public` khỏi `public`, `anon`, `authenticated`, sau khi cấp rõ
cho `service_role` đúng những hàm role này đang gọi được (không cấp hàng loạt, để không mở lại hàm đã khóa); đổi default privileges tương ứng. Điều kiện tiên quyết có test: trình duyệt không gọi
Supabase ngoài `auth.*`, server chỉ dùng service role. Không đụng `storage.objects` (owner là
`supabase_storage_admin`, trình duyệt không dùng Storage trực tiếp). Trước khi áp phải chạy truy vấn chụp grant
chỉ đọc và lưu riêng để quay lui. Áp, đặt thời hạn access token ngắn hơn và thu hồi phiên khi xóa người dùng
thuộc V2 W5b-4.

### Quyết định của người lập plan (chờ chủ dự án xác nhận)

- Thiếu bảng và chép thiếu làm job backup fail ngay. Nếu dump của Supabase CLI bỏ thêm bảng nào ngoài
  `auth.schema_migrations`, backup đêm đầu sẽ đỏ. Vì vậy cần chạy `workflow_dispatch` ngay sau merge.
- Dữ liệu đổi trong lúc backup không làm backup fail, chỉ làm drill báo `CHANGED`.
- Xóa nháp khi đổi người dùng, không gắn nháp theo từng người: đơn giản và ưu tiên riêng tư. Đổi lại, người dùng
  mất nháp khi một người khác đăng nhập trên cùng thiết bị.
- Kiểm tra DB đích bật luôn ở môi trường ngoài production, không qua cờ: chỉ ảnh hưởng máy phát triển và E2E.
- PR 02 chỉ đo và ghi giới hạn trễ của cache giữa instance, không sửa. Báo cáo đã chốt trễ tới 5 phút sau một
  khoản thu ở instance khác; đề xuất PR 05 rút TTL hoặc thêm version từ DB.

### BLOCKED và PENDING

- BLOCKED (DEC-08): khôi phục Storage đầu cuối, chạy fixture SQL R-019 trên DB riêng, mọi mutation thử.
- PENDING: áp migration R-019 và chạy fixture trong transaction rollback (W5b-4, cần duyệt); thời hạn access
  token trên cloud; backup và drill thật với manifest v2; xác nhận `VERCEL=1` ở runtime production; kiểm tra
  MM-G11 trên thiết bị thật (P07-2); phiên manager thật cho ma trận actor.

## 13.3 PR 03 — MM-03: fixture BI, telemetry và baseline đo lường

### Phạm vi

| Gap / mục | Việc PR 03 làm trong repo | Còn lại (trạng thái) | Liên kết |
|---|---|---|---|
| Fixture BI (brief §5.3) | Fixture tài chính xác định cho ba tòa mẫu, khớp kết quả chuẩn ngày 19/12/2026; gồm ca BI-02 và BI-06; bộ sinh dữ liệu S/M/L (brief §8.3) | PR 05 và PR 07 dùng lại, không tạo fixture thứ hai | brief §5.3 |
| Lỗi Dashboard cần sửa cùng pilot | Test đặc tả bằng fixture, đánh dấu `it.fails` để PR 05 bắt buộc lật | Sửa truy vấn và điều hướng: PR 05 | MM-G20, brief §4 |
| MM-G09 baseline tải | Telemetry đủ trường §8.1, ghi mẫu đại diện có cờ, script tổng hợp p50/p95/p99 và script đo tuần tự có chặn | Số thật trên môi trường tách biệt: BLOCKED (DEC-08) | V2 P09-4 (R-014) |
| MM-G14 query budget | Test đếm DB round-trip của Dashboard, Building Detail và danh sách công nợ; số round-trip không đổi khi số tòa, phòng, hóa đơn tăng | So trước/sau trên DB thật: BLOCKED (DEC-08) | V2 P09-4 |
| MM-G17 egress | Ghi phương pháp đo; test đo kích thước snapshot RPC theo S/M/L | Số egress nhà cung cấp: PR 08, BLOCKED (DEC-08) | — |
| Trình duyệt | Spec Playwright đo một lượt điều hướng Dashboard và Building Detail trên tòa QA | Chạy spec: PENDING (cần phiên thật) | `tests/e2e` |

### Ngoài phạm vi

- Thử tải, burst, soak hay stress (brief §8.3) và forecast năng lực: PR 08, cần môi trường tách biệt (DEC-08).
- Sửa lỗi drill-down quá hạn, gom đếm một lượt, trường `finance` trong summary: PR 05.
- Thêm dependency (k6, autocannon…), APM bên ngoài, bảng lưu telemetry trong DB.
- `scripts/dashboard-spike*.mjs` đọc `.env` và gọi service role vào DB dùng chung; PR 03 không dùng và không
  sửa chúng, chỉ ghi trong runbook rằng không được dùng để lấy baseline.
- Không có thay đổi hiển thị. Không cần quy trình UI polish.

### Phát hiện khi lập plan

1. Log `[api-performance]` (`server/plugins/api-performance.ts`) ghi `route: event.path.split('?')[0]`, tức là
   path thật có slug tòa, mã hóa đơn hay UUID. Trái brief §8.1 (không ghi URL chứa định danh). h3 đặt
   `event.context.matchedRoute.path` (dạng `/api/buildings/:id/summary`) trước `beforeResponse`.
2. Log chỉ có request chậm hoặc 5xx, nên không tính được p95 (brief §8.1). Không có mẫu đại diện.
3. `scripts/benchmark-api-performance.mjs` đọc số round-trip bằng regex `db;[^,]*;dur=`, không khớp header
   `db;dur=…;desc="N round-trips"`, nên `maxDbRoundTrips` luôn `null`; script không có cold/warm, p99, chặn môi
   trường, và in route thật.
4. Dashboard (`server/repositories/dashboard/index.ts`):
   - D1: mục `overdue_invoices` luôn mang `period` hiện tại dù hóa đơn quá hạn thuộc kỳ khác (lỗi brief §4).
   - D2: số lượng quá hạn đếm mọi hóa đơn trong snapshot, còn số tiền chỉ cộng hóa đơn trong cửa sổ năm
     dương lịch. Sang tháng 1, nợ tháng 12 vẫn được đếm nhưng số tiền là 0.
   - D3: `today` lấy theo UTC (`toISOString`), còn danh sách hóa đơn dùng ngày Asia/Ho_Chi_Minh
     (`server/services/billing/invoice-query.ts`). Từ 00:00 đến 07:00 giờ Việt Nam hai màn hình lệch một ngày;
     ngày 01/01 còn lệch cả năm của cửa sổ.
   - D4: danh sách lọc `overdue` yêu cầu `status = 'issued'`, Dashboard chỉ xét `balance > 0`. Hóa đơn `partial`
     quá hạn có trong Dashboard nhưng không có trong drill-down.
   - Vòng đếm quá hạn theo từng tòa duyệt toàn bộ hóa đơn (O(tòa × hóa đơn), MM-G20).
5. Đã có mẫu test đếm round-trip qua `event.context.apiPerformance.dbRoundTrips` với `#supabase/server` mock
   (`tests/server/dashboard/large-snapshot.test.ts`); PR 03 mở rộng mẫu này thay vì dựng công cụ mới.

### Quy tắc và hợp đồng

**Fixture tài chính** (`tests/__fixtures__/property/finance.ts`). Phòng trong `buildings.ts` có thêm
`room_number` (101, 102, … theo thứ tự hiện có). Kỳ 10, 11, 12/2026 cho mỗi tòa. `gracePeriodDays = 0`,
`overdue_date = due_date`. Không tên người thuê thật; tên người thuê dạng `Người thuê mẫu NN`.

| Tòa | Hóa đơn chưa trả đủ (phòng, kỳ, tổng, đã trả, còn, hạn) | Hóa đơn đã trả đủ |
|---|---|---|
| Vĩnh Tân | 101, 10/2026, 3.200.000, 0, 3.200.000, 05/11/2026 (quá hạn, BI-02); 102, 12/2026, 4.500.000, 1.500.000, 3.000.000, 25/12/2026 (`partial`) | 3 × 17.000.000 (kỳ 10, 11, 12) |
| Thảo Điền | 103, 11/2026, 3.500.000, 0, 3.500.000, 05/12/2026 (quá hạn); 104, 12/2026, 3.500.000, 0, 3.500.000, 28/12/2026, phát hành lại thay hóa đơn `void` 3.800.000 | 2 × 15.000.000 (kỳ 10, 11) |
| Bình Thạnh | 105, 11/2026, 2.800.000, 0, 2.800.000, 10/12/2026 (quá hạn); 106, 12/2026, 2.200.000, 0, 2.200.000, 05/01/2027 (nợ tháng 12 sang tháng 1) | 2 × 21.000.000 (kỳ 10, 11) |

Kết quả chuẩn `BI_CANONICAL` tại `2026-12-19` (giờ Việt Nam): tổng phát hành không tính `void` 142.700.000,
đã thu 124.500.000, còn thu 18.200.000, quá hạn 9.500.000 trên 3 hóa đơn, 6 hóa đơn chưa trả đủ, tỷ lệ thu
`124.5/142.7` (tỷ lệ chính xác, hiển thị 87,2% khi làm tròn một chữ số thập phân), lấp đầy 42/48. Fixture xuất bộ chuyển đổi sang dạng snapshot
`dashboard_source_snapshot` và dạng dòng `invoice_browse_rows`, để test không tự dựng dữ liệu riêng.

**Bộ sinh S/M/L** (`tests/__fixtures__/property/scale.ts`): theo bảng brief §8.3 (tòa, phòng, hóa đơn), sinh
tất định không dùng `Math.random`, tỷ lệ trạng thái phòng và hóa đơn cố định. Chỉ dùng trong test và script
cục bộ, không ghi vào DB.

**Lỗi đặc tả.** D1–D4 viết thành test theo hành vi đích, đánh dấu `it.fails` kèm comment `PR 05 lật test này`.
Khi PR 05 sửa, test chuyển đỏ cho tới khi bỏ `.fails`. Số chuẩn (tổng, đã thu, quá hạn) là test thường.

**Telemetry (§8.1).**
- `apiRouteTemplate(event)`: dùng `event.context.matchedRoute?.path`; không có thì `/api/*`. Log không bao giờ chứa path thật hay query.
- Bản ghi có `kind: 'slow' | 'error' | 'sample'`. Request không chậm và không lỗi được ghi với xác suất
  `NUXT_API_PERF_SAMPLE_RATE` (0–1, mặc định 0, giá trị sai coi là 0). Production không đổi khi không đặt biến.
- Trường: `requestId`, `method`, `route` (template), `status`, `durationMs`, `coldStart`, `region`,
  `dbRoundTrips`, `storageRoundTrips`, `externalRoundTrips`, `timings`, `responseBytes`. Không thêm định danh
  người dùng.

**Query budget (MM-G14).** `tests/server/performance/budgets.ts` giữ số round-trip tối đa cho
`GET /api/dashboard/summary`, `GET /api/buildings/:id`, `GET /api/buildings/:id/summary`,
`GET /api/rooms?building_id`, `GET /api/invoices?status=overdue` theo vai trò owner, ghi bằng số đo khi viết
test (ratchet: chỉ được giảm). Mỗi route phải cho cùng số round-trip ở S, M, L. Payload Dashboard không được
đổi khi chỉ tăng số hóa đơn; kích thước snapshot RPC theo S/M/L được ghi vào `verification.md` làm đầu vào
MM-G20 và MM-G17.

**Script đo** (`scripts/perf/measure-api.mjs`, Node thuần, thay `benchmark-api-performance.mjs`):
- `summarize --log <file>`: đọc NDJSON bản ghi `[api-performance]`, nhóm theo `method route`, xuất count,
  p50/p95/p99, tỷ lệ 5xx, số 429, số cold start, p95 và max của round-trip và bytes. Dòng có route chứa UUID
  hoặc chữ số bị loại và đếm vào `rejectedRoutes`.
- `run`: chỉ GET, tuần tự, một kết nối; bắt buộc `--i-confirm-isolated-environment` và `--base-url` tường
  minh; host khác `localhost`/`127.0.0.1` cần thêm `--allow-host <host>` trùng host của URL. Cookie lấy từ
  `MEASURE_COOKIE`, không bao giờ in. Danh sách route là JSON `{ template, path }`; báo cáo chỉ in `template`.
  Lần đầu mỗi route là cold, còn lại là warm.
- Không có chế độ đồng thời; tải thuộc PR 08.

**Egress (MM-G17), phương pháp.** Ba số tách nhau: byte response ứng dụng (`responseBytes` của telemetry),
byte DB→ứng dụng (kích thước JSON kết quả RPC/PostgREST, đo trong test với S/M/L và trên môi trường tách biệt
bằng script), egress nhà cung cấp (bảng usage của Supabase và Vercel theo ngày, đối chiếu với tổng hai số
trên). Số nhà cung cấp chỉ ghi trong PR 08.

### Quyết định của người lập plan (chờ chủ dự án xác nhận)

- Fixture tài chính nằm cạnh fixture occupancy (`tests/__fixtures__/property/`), dạng snake_case của snapshot
  và browse rows. Sai thì PR 05 phải viết adapter thêm; chi phí nhỏ.
- Lỗi D1–D4 ghi bằng `it.fails` thay vì sửa ngay, để PR 03 không đổi hành vi. Nếu chủ dự án muốn sửa D3 (múi
  giờ) sớm, có thể kéo vào PR 05 Task đầu.
- Ghi mẫu bằng biến môi trường, mặc định tắt. Nếu bật ở production với tỷ lệ cao, log tăng theo tỷ lệ.
- Budget là số đo hiện tại, không phải mục tiêu. Mục tiêu P95 theo brief §8.1 chỉ áp sau khi có số thật.
- Xóa `scripts/benchmark-api-performance.mjs` (không có tham chiếu trong docs hay package.json) thay vì sửa.

### BLOCKED và PENDING

- BLOCKED (DEC-08): p50/p95/p99, RPS, lỗi, egress và so query budget trên DB thật cho Dashboard, Building
  Detail, danh sách công nợ; mọi thử tải.
- PENDING: chạy spec Playwright đo trình duyệt trên tòa QA (`npm run e2e -- mm03-perf-timing`); đặt
  `NUXT_API_PERF_SAMPLE_RATE` trên môi trường tách biệt khi có; xác nhận `matchedRoute.path` có mặt trên
  runtime Vercel qua một dòng log mẫu.

## 13.5 PR 05 — MM-04A/06: overdue drill-down, đếm một lượt và finance trong summary

### Phạm vi

| Gap / mục | Việc PR 05 làm trong repo | Còn lại (trạng thái) | Liên kết |
|---|---|---|---|
| Lỗi brief §4, D1 | Mục quá hạn mang kỳ cũ nhất còn quá hạn và số kỳ; liên kết mở danh sách hóa đơn lọc `overdue` của tòa, mọi kỳ, thay cho trang kỳ hiện tại | Mục tổng "3 hóa đơn quá hạn" trên Dashboard: PR 06 (BLOCKED, DEC-11) | BI-02 |
| D2 (nợ tháng 12 sang tháng 1) | Quá hạn tính ngoài cửa sổ năm của biểu đồ; file migration `dashboard_source_snapshot_v2` trả thêm hóa đơn còn nợ của kỳ trước năm, sau cờ | Áp migration và bật cờ: PENDING | BI-06 |
| D3 (múi giờ) | Dashboard dùng ngày Asia/Ho_Chi_Minh cho `today`, kỳ hiện tại, hạn hợp đồng và khóa cache | — | BI-06 |
| D4 (`partial`) | Một quy tắc quá hạn dùng chung cho Dashboard, danh sách, badge; D4 chạy qua repository thật | — | BI-02 |
| MM-G20 | Đếm quá hạn một lượt O(hóa đơn); v2 chỉ trả cột cần dùng; ghi kích thước snapshot | Payload trên DB thật: BLOCKED (DEC-08) | MM-G17 |
| `finance` (brief §5.2) | Quy tắc thuần, repository hai truy vấn, facade Finance; summary có `finance` khi có quyền và cờ bật | Hiển thị: PR 06 (BLOCKED); số thật trên tòa QA: PENDING | — |
| MM-G24 | Không sửa; ghi quyết định hoãn | Tín hiệu phiên bản dữ liệu chia sẻ: hoãn | §13.2 Task 19 |

### Ngoài phạm vi

- Bố cục mới, thẻ tổng quá hạn, hiển thị `finance` ở Building Detail: PR 06 (DEC-11). PR 05 chỉ sửa đích liên
  kết, nhãn kỳ, lựa chọn "Tất cả năm" ở danh sách hóa đơn và một nhãn tỷ lệ thu.
- Áp migration, bật cờ trên Vercel, sinh lại `database.types.ts`.
- Gom tổng tiền xuống SQL (pre-aggregate): quy tắc tiền phải giữ một nơi trong TS; xem lại sau khi có số thật.
- Tín hiệu phiên bản dữ liệu chia sẻ giữa instance và TTL báo cáo đã chốt (300 giây): cần một round-trip DB mỗi
  request hoặc migration mới, không rẻ. Hoãn sang đợt MM-04C, quyết định TTL vẫn chờ chủ dự án.
- Capability `finance.read` mới.

### Phát hiện khi lập plan

1. `dashboard_source_snapshot` (`supabase/sql-editor/phase-3-final-dashboard-billing-rpcs.sql`) lọc
   `period_year = p_current_year`. Trên DB thật, tháng 1 không có hóa đơn tháng 12, nên D2 mất cả số lượng lẫn
   số tiền. Fixture mock trả mọi kỳ nên test PR 03 chỉ thấy mất số tiền. Sửa TS không đủ.
2. RPC trả `to_jsonb(i)` đủ cột hóa đơn, gồm `invoice_profile_snapshot` (JSON). TS chỉ dùng 6 cột và
   `charge_type`, `amount` của khoản phí.
3. Danh sách hóa đơn luôn gửi `period_year` (mặc định năm nay). Không có cách xem nợ mọi năm, nên drill-down
   từ Dashboard không thể khớp số đếm khi nợ thuộc năm trước.
4. Portal (`app/utils/tenant-portal/invoice-statement.ts`) đã coi `partial` quá hạn là quá hạn; danh sách nội
   bộ và badge thì không. Ba nơi, ba quy tắc.
5. Mọi role nội bộ đều có `billing.read`. Không có capability tài chính riêng; `operations-report.read` cũng có ở
   manager.
6. Theo D-12 (V2), `paidAmount` của Dashboard là Σ `invoices.paid_amount`, gồm cấn trừ cọc và tiền có sẵn.

### Quy tắc và hợp đồng

**Quá hạn (một nguồn).** `app/utils/billing/overdue.ts`: `PAYABLE_INVOICE_STATUSES = ['issued', 'partial', 'overdue']`;
`isOverdueInvoice({ status, balance, overdueDate }, today)` đúng khi trạng thái thuộc danh sách trên,
`balance > 0` và `overdueDate < today` (chuỗi `YYYY-MM-DD` giờ Việt Nam). Repository danh sách dựng bộ lọc
PostgREST từ cùng hằng số; `deriveInvoiceListStatus`, Dashboard, portal và Finance gọi cùng hàm. Hóa đơn
`partial` quá hạn hiển thị badge "Quá hạn" ở danh sách nội bộ, như portal.

**Đối soát Finance.** Đối soát chỉ cảnh báo với hóa đơn đã trả trước ngày 1 của kỳ và với các khoản điều chỉnh.

**Ngày nghiệp vụ.** Mọi `today`, kỳ hiện tại, ngày hết hạn hợp đồng (+7, +30 ngày) và ngày trong khóa cache
Dashboard lấy từ `vietnamDateISO()` (`server/utils/date.ts`) và cộng ngày trên chuỗi ngày, không qua
`toISOString`. Ranh giới kỳ của khoản thu: `paid_at` đổi sang ngày Việt Nam trước khi so.

**Dashboard.** Một lượt duyệt cho mỗi mối quan tâm (biểu đồ/doanh thu, quá hạn), không có vòng tòa × hóa đơn: biểu đồ và doanh thu giữ phạm vi năm (brief §5.2); quá hạn theo tòa
tính cho mọi hóa đơn snapshot trả về. Mục `overdue_invoices` có `period` = kỳ cũ nhất còn quá hạn,
`periodCount` = số kỳ khác nhau, `count`, `amount`. Nhãn kỳ: một kỳ thì "10/2026"; nhiều kỳ thì "Từ 10/2026".
Liên kết: `/dashboard/invoices?building_id=<id>&status=overdue&period_year=all`. Hai loại việc còn lại giữ
liên kết trang kỳ. Nhãn donut đổi thành "Tỷ lệ thu hóa đơn tháng này"; tỷ lệ trên tổng phải thu (khi PR 06
thêm) phải có nhãn "Tỷ lệ thu trên tổng phải thu".

**`dashboard_source_snapshot_v2` (chỉ file).** Cùng tham số và dạng JSON với v1. `periods` = kỳ năm hiện tại
∪ kỳ có hóa đơn còn nợ (`status in ('issued','partial','overdue')`, `balance_amount > 0`). `invoices` = hóa đơn
của kỳ năm hiện tại ∪ hóa đơn còn nợ của kỳ trước; mỗi dòng chỉ có `billing_period_id`, `total_amount`,
`paid_amount`, `balance_amount`, `status`, `overdue_date` và `invoice_charges` (`charge_type`, `amount`); hóa
đơn ngoài năm có `invoice_charges = []`. `security invoker`, `search_path = ''`, thu hồi `EXECUTE` khỏi
`public`, `anon`, `authenticated`, cấp cho `service_role` (test tĩnh R-019). Code gọi v2 khi
`NUXT_DASHBOARD_SNAPSHOT_V2=true` (server, mặc định tắt). Nếu v2 trả lỗi "không tìm thấy hàm" (`PGRST202`
hoặc `42883`), repository gọi lại v1 trong cùng request và cảnh báo một lần mỗi instance.

**Finance trong summary.**
- Hợp đồng: `finance?: BuildingFinance | null` với sáu trường của brief §5.2, đều là số nguyên VND an toàn.
- Phạm vi: tòa, kỳ `P` = tháng hiện tại giờ Việt Nam; hóa đơn không `void`, không `draft`, kỳ ≤ `P`. Hóa đơn
  `void` bị loại nên hóa đơn phát hành lại chỉ được đếm một lần.
- `closingBalanceVnd` = Σ `balance_amount` của hóa đơn kỳ ≤ `P`. Đây cũng là số "Còn thu" của Dashboard.
- `netBilledVnd` = Σ `total_amount` của hóa đơn kỳ `P`.
- `netCollectedVnd` = Σ khoản thu hóa đơn chưa xóa (`deleted_at is null`), mọi `funding_source` (D-12), có ngày
  Việt Nam ≥ ngày đầu kỳ `P`, trên hóa đơn kỳ ≤ `P`. Cọc chưa phân bổ (`contract_payments`) không bao giờ vào.
- `openingBalanceVnd` = Σ `balance_amount` của hóa đơn kỳ < `P` + khoản thu trong kỳ `P` trên các hóa đơn đó.
- Đối soát: `closing` phải bằng `opening + netBilled − netCollected`. Lệch thì vẫn trả số và thêm cảnh báo
  `FINANCE_RECONCILIATION_MISMATCH`, không tự sửa. `overdueVnd`, `overdueCount` theo quy tắc quá hạn, là tập
  con của `closing` (`overdueVnd ≤ closingBalanceVnd`), không cộng thêm vào đâu.
- Bốn trạng thái: không quyền hoặc cờ tắt → không có khóa `finance`; lỗi tải → không có khóa `finance` và cảnh
  báo `FINANCE_UNAVAILABLE`; không có hóa đơn hay khoản thu nào trong phạm vi → `finance: null`; có dữ liệu
  → đối tượng, kể cả khi mọi số bằng 0. Lỗi Finance không làm hỏng occupancy.
- Quyền: `can(user, 'billing.read')`, kiểm sau khi `BuildingService.get` đã kiểm phạm vi tòa (404 cho tòa
  ngoài phạm vi). Cờ `NUXT_BUILDING_FINANCE_SUMMARY` (server, mặc định tắt).
- Module: quy tắc ở `server/domains/finance/rules.ts`, facade `server/domains/finance/index.ts`
  (`getBuildingFinance`), repository `server/repositories/finance/building-receivables.ts` (thêm
  `server/repositories/finance/**` vào `owns` của `finance`). Property gọi facade Finance.
- Query budget: `buildings.summary` giữ 4 khi cờ tắt hoặc không có quyền; thêm khóa
  `buildings.summary.finance` = 6 (hai truy vấn: hóa đơn trong phạm vi qua `invoice_browse_rows`, khoản thu từ
  đầu kỳ). Số dòng tỷ lệ với số phòng, không với lịch sử. `dashboard.summary` 4 và `invoices.listOverdue` 3
  không đổi.

### Quyết định của người lập plan (chờ chủ dự án xác nhận)

- Quyền tài chính dùng `billing.read`. Nếu manager không được xem tổng tài chính, cần capability mới (đổi
  `app/utils/constants/permissions.ts` và test ma trận actor); chi phí nhỏ, nhưng là quyết định sản phẩm.
- D2 sửa bằng RPC v2 mới, không sửa v1 và không thêm truy vấn ở Dashboard. Đến khi áp migration và bật cờ, Dashboard
  thật vẫn mất nợ năm trước vào tháng 1; test `legacy snapshot` ghi rõ giới hạn này.
- D1, D3, D4 và liên kết mới không qua cờ: là sửa lỗi; quay lui bằng revert.
- `closing` lấy từ số dư lưu trong DB, `opening` tính độc lập để phép đối soát có ý nghĩa.
- `finance: null` nghĩa là "không phát sinh trong phạm vi", kể cả tòa chỉ có hóa đơn cũ đã trả đủ.
- Thẻ tổng "N hóa đơn quá hạn" (một thao tác tới đúng 3 dòng của BI-02) cần chỗ trên bố cục mới: PR 06. PR 05
  chứng minh URL đích trả đúng 3 dòng, tổng 9.500.000 ₫, bằng test service.

### BLOCKED và PENDING

- BLOCKED (DEC-11): thẻ tổng quá hạn và hiển thị `finance`. BLOCKED (DEC-08): kích thước payload và thời gian
  của v1/v2 trên DB thật.
- PENDING: áp `dashboard_source_snapshot_v2` và chạy `supabase/tests/mm05-dashboard-snapshot-v2.sql` trong
  transaction rollback; bật `NUXT_DASHBOARD_SNAPSHOT_V2` rồi `NUXT_BUILDING_FINANCE_SUMMARY`; BI-02 và BI-06
  trên trình duyệt với tòa QA; quyết định TTL báo cáo đã chốt.

## 13.6 PR 06 — MM-04A UX: bố cục Dashboard, trang tòa nhà và trợ lý

Chủ dự án duyệt DEC-11 ngày 23/12/2026, gồm ba điểm:

1. **Bố cục** theo mẫu: Dashboard đưa "Còn phải thu" và "Hóa đơn cần thu" lên đầu; trang tòa nhà có sơ đồ phòng theo tầng.
2. **Mẫu số lấp đầy** gồm phòng bảo trì, không gồm phòng lưu trữ (42/48 = 87,5%), giữ nguyên quy tắc §7.
3. **Nợ chuyển kỳ**: "Nợ từ kỳ trước + Phát sinh tháng 12 − Đã thu trong tháng 12 = Còn phải thu"; "quá hạn" luôn là một phần của "còn phải thu".

### Dữ liệu

- `GET /api/dashboard/receivables?data_scope=` và `GET /api/buildings/[id]/receivables` trả cùng kiểu `ReceivablesOverview`: số theo từng tòa (dùng lại `computeBuildingFinance`), tổng là phép cộng các tòa, và danh sách hóa đơn còn nợ. Tách khỏi summary để lỗi tài chính không làm mất phần còn lại của trang.
- Quyền: Dashboard cần `dashboard.read` và `billing.read`, phạm vi theo `getReportingScope`. Trang tòa cần `buildings.read` và `billing.read`; ngoài phạm vi trả 404.
- Cờ `buildingFinanceSummary` tắt thì trả `data: null` và không truy vấn; UI ẩn khối tài chính.
- Truy vấn nhiều tòa đọc theo trang 1.000 dòng, sắp theo `id`, và chia `building_id` thành lô 100. Số lượt truy vấn vì thế tăng theo số trang, không theo số tòa.
- Mỗi tòa trả tối đa 5 hóa đơn mỗi nhóm (quá hạn, chưa quá hạn), đến hạn sớm nhất trước; trang tòa nhà nhận đủ hóa đơn quá hạn để đánh dấu phòng. Không trả tên, số điện thoại hay mã người thuê.
- Tính toán lỗi hoặc DB lỗi thì trả lỗi, không trả số 0.
- Sơ đồ tầng lấy phòng từ `GET /api/buildings/[id]/summary?include=rooms`, theo quyền và phạm vi như các ô số liệu. Không dùng danh sách phòng chung vì danh sách đó lọc bỏ tòa đang ẩn.

### Giao diện

- Cờ công khai mới `buildingIntelligenceUi` (`NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI`), mặc định tắt; tắt thì giữ đúng bố cục cũ. Bật sau `propertySummaryV2` và `buildingFinanceSummary`.
- Nhãn "Chưa quá hạn" thay cho "Chưa đến hạn" của mẫu: hóa đơn đã qua ngày đến hạn nhưng còn trong thời gian gia hạn vẫn nằm ở nhóm này.
- Bộ lọc tòa áp cho công nợ, lấp đầy, hóa đơn, bảng theo tòa, việc cần xử lý và doanh thu. Hợp đồng chỉ có số toàn phạm vi nên ghi rõ "toàn phạm vi" khi đang lọc.
- Khối hợp đồng, doanh thu năm và việc cần xử lý khác (thiếu chỉ số, chưa phát hành) vẫn còn. Mục quá hạn trong danh sách đó chỉ ẩn khi khối "Hóa đơn cần thu" đang hiện dữ liệu.
- Trang tòa nhà giữ dịch vụ, vận hành, thiết lập và vùng nguy hiểm.
- Trạng thái: đang tải; lỗi "—" kèm "Thử lại"; chưa có phòng; hết nợ 0 ₫; không có quyền thì không có khối tài chính.
- Trợ lý đổi tiêu đề thành "Trợ lý", liên kết thành nút. Vẫn chỉ bật ở dev như trước. Không ghi "chỉ đọc" như mẫu vì trợ lý hiện còn luồng xác nhận thao tác ghi.

## 13.7 PR 07 — MM-05A: câu hỏi xác định qua facade, quota theo lần gọi, fallback và liên kết đúng

### Phạm vi

| Gap / mục | Việc PR 07 làm trong repo | Còn lại (trạng thái) | Liên kết |
|---|---|---|---|
| Brief §7.1 bước 2 | Bộ định tuyến xác định: chuẩn hóa câu hỏi, nhận intent, phân giải tòa/kỳ trong phạm vi, dựng câu trả lời bằng template; thiếu hoặc mơ hồ thì hỏi lại | Tỷ lệ 70–80% xử lý nội bộ trên câu hỏi thật: PENDING | BI-01, BI-05 |
| MM-G06 | Tool đọc và bộ định tuyến chỉ gọi `server/domains/*/index.ts`; thêm facade `billing`, `operations`, `utilities`; truy vấn tòa của AI chuyển vào Property | Planner/executor ghi vẫn import sâu (MM-05B) | baseline |
| MM-G07 | Giữ chỗ quota ngay trước từng HTTP request ra provider (fetch bọc), tính cả lỗi, retry, fallback; 40/ngày, 15/phút toàn hệ thống, giới hạn theo người dùng; file migration, chưa áp | Áp migration, chạy SQL test, đối chiếu số provider ghi nhận: PENDING | §7.2 |
| §7.2 model | Chỉ model trong danh sách miễn phí đã xác nhận; model trả phí hoặc lạ ở primary/fallback/provider thay thế ⇒ tắt đường LLM (chỉ trong pilot, xem quyết định) | Bỏ opt-in trả phí toàn cục: chờ chủ dự án | capability `ai-agent-foundation` |
| §7.2 thời gian | Pilot: 3 bước, 600–1.200 output token, deadline toàn lượt 25 s, `maxRetries: 0` | Đo p95 trên host thật: BLOCKED (DEC-08) | — |
| MM-G22 | Mọi số tổng hợp của AI lấy từ `getDashboardSummary` với cùng `data_scope` (mặc định `real`) nên cùng phạm vi Dashboard | — | BI-01 |
| MM-G23 | Danh sách tòa có `page`, `pageSize ≤ 50`, `total` đếm riêng, `hasMore`; tên tòa phân giải trên toàn phạm vi, không cắt 100 | — | BI-05 |
| Ghi từ đường đọc | `calculate_billing_draft` (gọi `applyDue`, ghi `contracts`) chuyển sang mode `plan`; pilot không có tool ghi hay tool plan; test "tool đọc không ghi" | Draft chỉ-đọc thật sự: MM-05B | baseline §3 |
| BI-08 | Hết quota, timeout, model tắt hoặc thiếu bảng quota ⇒ câu xác định vẫn trả lời, câu cần LLM nhận câu trả lời dự phòng có liên kết điều hướng; không 503 trong pilot | Kiểm tra trên trình duyệt: PENDING | §7.2 |
| Bộ đánh giá §7.2 | 60 câu tiếng Việt, 6 nhóm × 10, chạy theo role trên facade thật với Supabase giả (fixture BI); không mạng | Chạy đường LLM: BLOCKED (cần provider và quota thật) | — |

### Ngoài phạm vi

- Mở lệnh ghi, preview/xác nhận mới, sửa planner/executor (MM-05B). Cờ `aiMutation*` không đổi; pilot bỏ qua chúng.
- Bố cục trợ lý mới (PR 06, DEC-11). UI chỉ: hiển thị câu trả lời có nguồn (mốc thời gian, phạm vi, liên kết), nút hỏi lại, gợi ý theo màn hình trong `AppAiDevChat` (đang chỉ bật ở dev).
- Áp migration, bật cờ trên Vercel, sinh lại `database.types.ts`. OCR (§7.3) không đổi.

### Phát hiện khi lập plan

1. Quota hiện tại (`acquire_ai_provider_request`, migration `20260802080015`) tính **một lần mỗi lượt chat**, không có giới hạn phút, và được giữ trước cả khi biết lượt có cần LLM. SDK `ai` mặc định retry 2 lần và `stopWhen` 8 bước, nên một lượt có thể gửi tới 24 request mà chỉ tính 1.
2. `resolveAiProviderConfig` cho phép primary trả phí qua `NUXT_AI_ALLOW_PAID_PRIMARY` (đúng capability đã chấp nhận), không kiểm model của provider `google`, và ném `Error` (500) khi cấu hình sai ở production.
3. `AiBuildingRepository` truy vấn thẳng bảng `buildings`, phạm vi `getVisibleBuildingIds` (gồm tòa QA), `limit(100)` không có tổng.
4. `get_meter_status` lấy kỳ mặc định bằng `getFullYear()/getMonth()` theo giờ máy chủ (UTC). `get_billing_period_overview` trả cả `auditEvents` (tên người thao tác).
5. `normalizeProviderError` biến mọi lỗi thành sự kiện `error`; client không có cách hiển thị câu trả lời có nguồn hay liên kết.

### Quy tắc và hợp đồng

**Cờ (server runtime, đọc mỗi request).** `NUXT_AI_READ_PILOT` (`aiReadPilot`, mặc định `false` ở mọi môi trường) bật toàn bộ hành vi pilot dưới đây. `NUXT_AI_MODEL_ENABLED` (`aiModelEnabled`, mặc định `NODE_ENV !== 'production'` như các cờ AI khác) là công tắc riêng cho model. `aiChatEnabled` vẫn là công tắc tắt toàn bộ trợ lý. Cờ tắt ⇒ đường cũ giữ nguyên, trừ hai sửa không qua cờ: `calculate_billing_draft` sang mode `plan`, và `tools.ts` gọi facade.

**Luồng một lượt trong pilot.** kill switch → Zod (`message`, `context?: { screen, buildingRef?, period?, dataScope? }`) → rate limit theo người dùng (có sẵn) → `beginTurn` → `routeAiQuestion` → nếu kết quả là `answer | clarify | refuse | navigate | unavailable` thì trả ngay, **không chạm provider và không giữ quota**; nếu là `llm` thì qua cổng LLM: `aiModelEnabled`, chính sách model, đối tượng quota có mặt. Cổng đóng hoặc lỗi giữa chừng (quota, timeout 25 s, lỗi provider) ⇒ câu trả lời `unavailable` gồm gợi ý câu hỏi xác định và liên kết điều hướng. Ngữ cảnh client chỉ được **thu hẹp**: `buildingRef` phân giải lại trong phạm vi, `dataScope ≠ real` cần `reporting.qa-scope`.

**Hợp đồng câu trả lời** (`app/types/ai.ts`, sự kiện SSE mới `{ type: 'answer', answer }`, kèm `text-delta` cùng nội dung để lịch sử cũ vẫn đọc được):

```ts
type AiAnswerKind = 'answer' | 'clarify' | 'refuse' | 'navigate' | 'unavailable'
interface AiReadAnswer {
  kind: AiAnswerKind
  intent: AiReadIntent | null
  text: string
  asOf: string | null                 // ISO; Dashboard: meta.generatedAt; tòa: summary.asOf
  scope: { dataScope: DataScope, buildingCount: number, buildingIds: string[] | 'all', period: string | null }
  figures: Record<string, number>     // số nguyên/tỷ lệ đúng như facade trả, để kiểm 100% đúng số
  total: number | null
  hasMore: boolean
  links: Array<{ label: string, href: string }>      // chỉ liên kết actor mở được
  choices: Array<{ label: string, message: string }> // hỏi lại
  source: 'deterministic' | 'llm'
}
```

**Intent pilot và nguồn (chỉ qua facade).**

| Intent | Ví dụ | Nguồn | Quyền thêm | Liên kết |
|---|---|---|---|---|
| `occupancy` | "Vĩnh Tân còn mấy phòng trống?" | 1 tòa: `property.getBuildingSummary`; nhiều tòa: `operations.getDashboardSummary` (`rooms`) | `rooms.read` | trang tòa; Dashboard |
| `overdue` | "Hóa đơn nào quá hạn?" | `pendingOperations` loại `overdue_invoices` của Dashboard | `billing.read` | `pendingOperationPath` (danh sách mọi năm của tòa); `/dashboard/invoices?status=overdue&period_year=all` |
| `collection` | "Tháng này thu được bao nhiêu?" | `billing.currentMonth`, `billingTrend` (năm hiện tại) | `billing.read` | báo cáo vận hành |
| `pending_operations` | "Hôm nay cần xử lý gì?" | `pendingOperations` | theo loại | `pendingOperationPath` |
| `expiring_contracts` | "Hợp đồng nào sắp hết hạn?" | `contracts.expiringSoon/Urgent` (chỉ tổng) | `contracts.read` | `contractsListPath` |
| `building_list` | "Có bao nhiêu tòa?" | `property.listBuildingRefs` (trang + `total`) | `buildings.read` | trang tòa |
| `navigate` | "Mở danh sách hóa đơn" | bảng liên kết tĩnh | theo trang | trang đích |

Không có intent nào đọc tên, số điện thoại, CCCD hay tài khoản người thuê. Câu hỏi đòi dữ liệu đó, hoặc đòi ghi (thu tiền, phát hành, hủy, xóa, sửa, mở kỳ, nhập chỉ số), nhận `refuse` có liên kết tới màn hình thao tác tay. Không trả lời được bằng intent ⇒ `llm`.

**Phân giải.** Văn bản chuẩn hóa: chữ thường, bỏ dấu (`normalize('NFD')`), gộp khoảng trắng. Tên tòa so khớp trên toàn bộ tòa trong phạm vi Dashboard (một truy vấn `id, slug, name`, đọc theo trang 1.000 dòng), khớp dài nhất thắng. Hai tòa trở lên cùng khớp ⇒ `clarify` với lựa chọn là tên tòa (không kèm số liệu). Tòa ngoài phạm vi hoặc không tồn tại ⇒ cùng một câu "Không tìm thấy tòa trong phạm vi của bạn" (không lộ sự tồn tại). Không nêu tòa: dùng `context.buildingRef` nếu có, nếu không trả tổng theo phạm vi Dashboard và nói rõ phạm vi. Kỳ: "tháng này" = kỳ hiện tại giờ Việt Nam; "tháng N" không năm = lần gần nhất ≤ kỳ hiện tại; `collection` không có kỳ ⇒ `clarify` ("Tháng này", "Tháng trước"); kỳ ngoài năm hiện tại ⇒ `navigate` tới báo cáo, không đoán số.

**Liên kết.** Bảng `AI_LINKS` ghi capability cho mỗi đích; `buildLinks(user, …)` bỏ liên kết actor không có quyền. Đường dẫn dựng bằng hàm sẵn có (`buildingPath`, `pendingOperationPath`, `invoicesListPath`, `contractsListPath`, `operationsReportPath`), không ghép chuỗi tay. Mọi id trong liên kết thuộc phạm vi đã phân giải.

**Quota theo lần gọi.** Migration `20261222090000_ai_provider_call_quota.sql` (chỉ file): bảng `public.ai_provider_calls` (`id uuid`, `provider`, `model`, `subject_hash`, `request_id`, `reserved_at`, `outcome` `reserved|succeeded|failed|aborted`, `http_status`, `completed_at`), RLS bật, thu hồi khỏi `public, anon, authenticated`, cấp `service_role`; hàm `reserve_ai_provider_call(p_provider, p_model, p_subject_hash, p_request_id, p_daily_limit, p_minute_limit, p_user_daily_limit, p_now default null, p_cooldown_seconds default 60)` (`p_now` null ⇒ `clock_timestamp()` đọc ngay sau khóa advisory) trả `(allowed, reason, retry_after_seconds, reservation_id)`: `pg_advisory_xact_lock` một khóa cố định, kiểm circuit trong `ai_provider_circuits`, đếm mọi dòng (mọi outcome) trong ngày UTC, 60 giây gần nhất và ngày UTC của người dùng, đủ chỗ thì chèn dòng `reserved`; `complete_ai_provider_call(p_reservation_id, p_outcome, p_http_status)`; `cleanup_ai_provider_calls(p_limit)` xóa dòng quá 35 ngày. Ba hàm `security invoker`, `set search_path = ''`, thu hồi `EXECUTE` khỏi `public, anon, authenticated`, cấp `service_role` (R-019). Code: `fetch` truyền vào SDK gọi `reserve` trước mỗi request; bị từ chối ⇒ ném `AiQuotaDeniedError` trước khi mở kết nối; thân request có `model`/`models` ngoài danh sách ⇒ ném `AiModelPolicyError`, không gửi. Hàm vắng mặt (`PGRST202`, `42883`, `42P01`) ⇒ cảnh báo `[ai] PROVIDER_CALL_QUOTA_MISSING` một lần mỗi instance, đánh dấu thiếu trong 5 phút, đường LLM đóng; câu xác định không bị ảnh hưởng. Pilot không gọi `acquire_ai_provider_request` (tránh đếm hai lần); `record_ai_provider_outcome` vẫn ghi circuit.
Ghi chú khi viết migration (Task 37): `reserve_ai_provider_call` có thêm tham số cuối `p_cooldown_seconds integer default 60` để circuit mở được chuyển sang nửa mở (một probe, lease 30 giây) như `acquire_ai_provider_request`; Task 38 truyền `ceil(circuitCooldownMs / 1000)`. Ba phép đếm (ngày UTC, 60 giây, ngày UTC của người dùng) tính trên toàn hệ thống, không lọc theo provider (MM-G07); provider vẫn được ghi trên dòng và circuit vẫn theo từng provider. `p_now` mặc định `null`: hàm đọc `clock_timestamp()` của DB ngay sau `pg_advisory_xact_lock`, nên dòng được đóng dấu theo thứ tự khóa (fix wave R1-a/R1-c; bản đầu dùng `now()`, là giờ bắt đầu transaction, có thể lệch dưới một giây). Code không truyền (chỉ fixture dùng để cố định thời điểm); cửa sổ 60 giây không có cận trên.

**Chính sách model (pilot).** `CONFIRMED_FREE_MODELS` (OpenRouter, hai model mặc định hiện có, đã qua `scripts/verify-ai-models.mjs`). Pilot mở đường LLM chỉ khi provider là `openrouter`, primary và fallback đều thuộc danh sách, khác nhau, `aiAllowPaidPrimary !== true`, có API key. Sai bất kỳ điều kiện ⇒ `llmUnavailable` với lý do (`PAID_MODEL_BLOCKED`, `UNCONFIRMED_MODEL`, `PROVIDER_NOT_CONFIRMED`, `MISSING_KEY`, `MODEL_DISABLED`, `QUOTA_UNAVAILABLE`), không ném 500. Fallback phía OpenRouter (`models: [fallback]`) là một HTTP request của ta nên tính một chỗ; số provider ghi nhận đối chiếu sau (PENDING).

**PII.** `redactForLlm` thay số điện thoại Việt Nam, dãy 9/12 chữ số (CMND/CCCD), email, dãy 8–19 chữ số (tài khoản), URL có `token=` hoặc `/object/sign/` bằng nhãn `[đã ẩn]` trong tin nhắn và lịch sử trước khi gửi. Tool pilot cho LLM: `list_buildings` (trang), `get_building_summary`, `get_portfolio_summary` — đều trả `AiReadAnswer` đã có ở đường xác định, không có trường người thuê; test liệt kê khóa được phép.

**Gợi ý theo màn hình.** `GET /api/ai/suggestions?screen=&buildingRef=` trả 3–5 câu chỉ thuộc intent xác định mà actor có quyền; không gọi provider.

### Quyết định của người lập plan (chờ chủ dự án xác nhận)

- Chặn model trả phí **chỉ khi `NUXT_AI_READ_PILOT` bật**; đường cũ giữ opt-in theo capability đã chấp nhận. Sai: phải bỏ opt-in toàn cục và sửa capability (nhỏ, nhưng là quyết định sản phẩm).
- Provider `google` coi là chưa xác nhận miễn phí ⇒ LLM tắt trong pilot. Sai: cần thêm danh sách model Google đã xác nhận (đổi code + test).
- Ngày quota theo UTC (khớp chu kỳ reset của OpenRouter và bảng cũ); giới hạn người dùng mặc định 10 request/ngày (`NUXT_AI_USER_DAILY_PROVIDER_LIMIT`), phút 15 (`NUXT_AI_GLOBAL_MINUTE_LIMIT`), ngày dùng `NUXT_AI_GLOBAL_DAILY_LIMIT` (40). Đếm bằng khóa advisory + đếm dòng: đơn giản, đúng khi đồng thời; với 40 dòng/ngày chi phí không đáng kể.
- `calculate_billing_draft` sang mode `plan` thay vì viết draft chỉ-đọc: capability chỉ nói "may be exposed". Sai: người dùng chỉ-đọc mất tool này khi tắt lập kế hoạch ghi, đến MM-05B.
- Câu trả lời occupancy cần `propertySummaryV2` bật (một quy tắc cho Dashboard, Detail, AI); cờ tắt ⇒ `navigate` tới Dashboard. Sai: cần tự cộng `sumOccupancy` qua từng tòa (N truy vấn).
- Bộ đánh giá chạy facade thật trên Supabase giả với fixture BI (mạnh hơn facade mock); chỉ dùng stub khi một facade không chạy được trên Supabase giả, có ghi lý do trong test.

### BLOCKED và PENDING

- BLOCKED: chạy đường LLM của bộ đánh giá và đối chiếu số request provider ghi nhận (cần provider, quota và DB riêng; DEC-08); đo p95 25 s trên host.
- BLOCKED (DEC-11): giao diện trợ lý mới.
- PENDING: áp `20261222090000_ai_provider_call_quota.sql` sau R-019, chạy `supabase/tests/mm07-ai-provider-call-quota.sql` trong transaction rollback; bật `NUXT_AI_READ_PILOT` ở môi trường thử; BI-01, BI-05, BI-08 trên trình duyệt với tòa QA; quyết định opt-in trả phí toàn cục.

## 13.8 PR 08 — MM-07/08: công cụ tải có chặn, mô hình chi phí và mẫu quyết định rollout

### Phạm vi

Theo quyết định ràng buộc của chủ dự án (20–21/12/2026): chưa có DB và runtime tách biệt (DEC-08), nên PR 08
chỉ viết **công cụ, mô hình và mẫu báo cáo**. Không chạy bất kỳ bài smoke, normal, expected, peak, burst, soak
hay stress nào lên bất kỳ đích nào; mọi số đo thật ghi `BLOCKED (DEC-08)`.

| Gap / mục | Việc PR 08 làm trong repo | Còn lại (trạng thái) | Liên kết |
|---|---|---|---|
| MM-G09, brief §8.3 | Định nghĩa 8 kịch bản (smoke, normal, expected, peak, burst, soak, stress, cuối tháng) và tỷ trọng thao tác dạng dữ liệu; runner Node thuần có chế độ `plan` (dry-run, không mạng) và `run` (chỉ GET, chặn bằng guard) | Chạy thật, p50/p95/p99, RPS, điểm bão hòa: BLOCKED (DEC-08) | V2 P09-4 |
| Guard đích tách biệt | Tách guard của `measure-api.mjs` thành module dùng chung, thêm kiểm DB ref cho runner tải | Có đích hợp lệ: BLOCKED (DEC-08) | design §13.3 |
| MM-G17, brief §9 | Mô hình chi phí thuần: lần gọi provider theo quota, egress Supabase từ byte snapshot S/M/L, số lần gọi function, backup; file giả định có nhãn nguồn từng dòng | Số usage thật của Supabase, Vercel, OpenRouter: PENDING (DEC-09); egress đo trên môi trường tách biệt: BLOCKED (DEC-08) | baseline §6, §10 |
| MM-07 báo cáo | Mẫu báo cáo năng lực và forecast (`capacity-report.md`), mọi ô số là `BLOCKED (DEC-08)` | Điền số: BLOCKED | brief §8.3 "Báo cáo cuối" |
| MM-08 rollout | Mẫu quyết định rollout pilot (`rollout-decision.md`): tiêu chí go/no-go, thứ tự bật cờ, công tắc tắt, các bước quay lui, checklist gom mọi mục PENDING của PR 02–07, đánh đổi PR 07 được giữ lại | Quyết định go/no-go: chủ dự án, sau khi có bằng chứng | brief §11 "Quy tắc phát hành", "Quay lui" |

### Ngoài phạm vi

- Chạy tải, đo provider thật, đọc dashboard thanh toán, đổi gói hay mua dịch vụ (DEC-02, DEC-09).
- Kịch bản có ghi (Billing phát hành, Payment, Meter, cuối tháng phát hành hàng loạt và push): chỉ định nghĩa,
  đánh dấu `runnable: false`; runner từ chối. Công cụ tải có ghi cần fixture ghi và DB riêng, làm ở PR sau DEC-08.
- Gọi `POST /api/ai/chat` trong bài tải (POST và có thể chạm provider). Lát AI 5% chỉ dùng `GET /api/ai/suggestions`.
- Sửa F-1 và M-3 của PR 07 (xem dưới), sửa capability đã chấp nhận, migration mới, UI (PR 06, DEC-11).
- Thêm dependency npm (k6, autocannon…). Không có file k6.

### Phát hiện khi lập plan

1. `scripts/perf/measure-api.mjs` đã có guard (cờ `--i-confirm-isolated-environment`, deny list `*.supabase.co`,
   `*.vercel.app`, host của `NUXT_PUBLIC_SITE_URL`, `MEASURE_DENY_HOSTS`, `--allow-host` cho host không local,
   chỉ GET) nhưng không kiểm DB phía sau app. Theo verification PR 02, `NUXT_NONPROD_DB_REF` trên máy dev hiện
   bằng project ref **production**, nên "có `NUXT_NONPROD_DB_REF`" không chứng minh được đích tách biệt.
2. Byte snapshot chỉ có từ dữ liệu mock: `[mm03-snapshot-bytes] S=561419 M=2787131 L=8340553` và
   `[mm05-snapshot-bytes] v1 S=285524 M=1417151 L=4240603 v2 S=382859 M=1806491 L=5662153`. Đây là cận trên
   thô của byte DB→ứng dụng cho một lần dựng Dashboard không trúng cache, không phải egress nhà cung cấp.
3. Hạn mức trong source: provider 40/ngày, 15/phút toàn hệ thống, 10/người/ngày (PR 07); chat 20/60 giây mỗi
   người; cache Dashboard 20 giây mỗi instance; OCR tắt, trần 1 USD/ngày. Hạn mức OpenRouter `:free` (50/ngày,
   20/phút) và Supabase Free (5 GB uncached, 5 GB cached) là số công khai ngày 19/12/2026, chưa xác minh trên tài
   khoản (DEC-09).

### Quy tắc và hợp đồng

**Guard dùng chung** (`scripts/perf/guard.mjs`): xuất `denyList(env)`, `assertTargetAllowed({ baseUrl,
confirmIsolated, allowHost, env })` (đúng hành vi hiện tại của `assertRunAllowed` phần host) và
`assertIsolatedDb(env)`. `measure-api.mjs` dùng lại `assertTargetAllowed`; test hiện có của nó giữ nguyên và PASS.
`assertIsolatedDb` (chỉ runner tải bắt buộc) từ chối trừ khi đủ cả bốn điều kiện:
- `PERF_LOAD_ALLOW` bằng đúng hostname của `--base-url` (cho phép tường minh, không wildcard);
- `PERF_LOAD_DB_REF` và `PERF_PRODUCTION_DB_REF` đều là project ref 20 ký tự `[a-z0-9]` và khác nhau;
- `NUXT_NONPROD_DB_REF` bằng `PERF_LOAD_DB_REF` (cùng kiểu kiểm với `isNonprodDbAcknowledged`);
- host không thuộc deny list. Với `PERF_PRODUCTION_DB_REF` đặt đúng ref production, hôm nay điều kiện thứ ba sai vì `NUXT_NONPROD_DB_REF` là ref production, nên runner không chạy được: đó là chủ đích.

Guard là **xác nhận** của người chạy, không phải phát hiện: mọi ref đến từ môi trường của runner, nên guard không thấy app đích thật sự dùng DB nào; app đích phải tự được khởi động với DB tách biệt. Bản sửa review cuối thêm hai lớp rẻ: hostname được bỏ dấu chấm cuối và chữ hoa trước mọi kiểm tra deny/allow (`x.vercel.app.` vẫn bị chặn), và nếu runner có `SUPABASE_URL`/`NUXT_PUBLIC_SUPABASE_URL` thì ref trong URL phải bằng `PERF_LOAD_DB_REF` (khác `PERF_PRODUCTION_DB_REF`).

Thông báo lỗi chỉ nêu tên biến, không in giá trị ref hay cookie.

**Kịch bản** (`scripts/perf/load/scenarios.mjs`, dữ liệu thuần). Mỗi kịch bản: `id`, `stages:
Array<{ durationSec, startVus, endVus }>`, `thinkTimeSec: [5, 10]`, `runnable`, `reason?`, `proves` (câu "điều cần
chứng minh" của brief). Giá trị đúng bảng brief §8.3: smoke 5 VU × 5 phút; normal 15 × 15; expected 30 × 30; peak
50 × 15; burst 10 → 50 trong 5 phút; soak 20 × 2 giờ; stress 50 → 100 tối đa 10 phút; cuối tháng `runnable: false`
(`reason: 'needs writes and push; BLOCKED until an isolated DB and write fixture exist (DEC-08)'`).
`OPERATION_MIX`: Portal 35, Dashboard 15, Property 10, Tenant/Contract 10, Billing 15, Payment 5, Meter 5, AI 5
(tổng 100). File route do người chạy cung cấp: `{ group, role, template, path }[]`, chỉ GET; cookie theo vai trò
lấy từ `PERF_LOAD_COOKIE_<ROLE>`, không bao giờ in. Nhóm không có route ⇒ từ chối, trừ khi có `--reweight-missing`
(chia lại tỷ trọng và ghi rõ trong báo cáo).

**Runner** (`scripts/perf/load-run.mjs`, `npm run perf:load`):
- `plan --scenario <id>`: không mạng, không cần guard; in lịch VU theo giây, số request ước tính (VU × 2 request /
  nhịp trung bình; ví dụ brief: 30 VU, nhịp 10 giây ⇒ khoảng 6 RPS) và trần request. Đây là chế độ duy nhất được
  chạy trong PR này.
- `run --scenario <id> --base-url <url> --routes <file> --i-confirm-isolated-environment [--allow-host <h>]
  [--arrival-rate <rps>] [--max-requests <n>] [--out <ndjson>]`: gọi `assertTargetAllowed` rồi `assertIsolatedDb`
  trước mọi `fetch`; kịch bản `runnable: false` bị từ chối. Mặc định closed-loop (VU, nhịp ngẫu nhiên có seed);
  `--arrival-rate` là open-loop để đối chiếu (brief: phát hiện suy giảm bị che bởi thời gian chờ). `redirect: 'manual'`,
  timeout mỗi request 30 giây.
- Điều kiện dừng sớm (hàm thuần `evaluateStop`): lỗi (5xx, timeout, lỗi mạng) > 2% trong cửa sổ 60 giây; số request
  đang xử lý tăng liên tục 5 phút; bất kỳ 401/403 trên route đã khai báo cho vai trò đó (sai quyền); chạm
  `--max-requests` (ngân sách). Ghi thời điểm dừng và lý do; sau khi dừng đo thời gian phục hồi bằng smoke 60 giây.
- Đầu ra: NDJSON mỗi request `{ t, vu, group, template, status, durationMs, bytes }` (chỉ template, không path, không
  body) và bản tóm tắt: số tài khoản (vai trò có cookie), VU tối đa, request đồng thời tối đa, RPS hoàn thành, p50/p95/p99
  theo template (dùng `percentile` của `measure-api.mjs`), tỷ lệ lỗi, số 429, timeout, lý do dừng, seed, SHA (`git rev-parse`
  do người chạy truyền qua `--sha`).
- Seam test: `fetchImpl`, `now`, `sleep`, `random` truyền vào; test không mở socket.

**Mô hình chi phí** (`scripts/perf/cost-model.mjs`, hàm thuần `computeCostModel(assumptions)`; CLI `npm run perf:cost --
--assumptions scripts/perf/cost-assumptions.json [--fixture S|M|L] [--format md|json]`). Mỗi giá trị trong file giả định
là `{ value, unit, basis: 'assumption' | 'source' | 'measured-mock' | 'public-pricing-unverified', note }`; mọi dòng
kết quả mang `basis` yếu nhất trong các đầu vào của nó. Quy tắc:
- Lần gọi provider/ngày = `min(globalDaily 40, userDaily 10 × người dùng AI hoạt động, globalMinute 15 × phút cao điểm)`;
  tháng = ngày × 30. So với hạn mức provider (OpenRouter `:free` 50/ngày, `public-pricing-unverified`): dùng > 70/85/95%
  ⇒ `warn`/`reduce`/`shed` theo brief §9.
- Giá chưa biết (`null`) ⇒ chi phí `UNPRICED`, **không bao giờ là 0**; tổng có dòng `UNPRICED` thì tổng cũng `UNPRICED`.
  Model `:free` có giá 0 kiểu `public-pricing-unverified`. OCR: tắt ⇒ 0 có ghi chú; bật ⇒ trần `1 USD/ngày × 30` (source).
- Egress Supabase: lượt dựng Dashboard không trúng cache/ngày × byte snapshot (`measured-mock`, v2 theo fixture) + các
  route khác (byte/request giả định) + backup (`MB/đêm × 30`; test ví dụ brief 100 MB × 30 = 3 GB). Uncached và cached tính
  **riêng**, so riêng với 5 GB mỗi loại, không cộng thành một quỹ.
- Function invocations/tháng = request/ngày theo tỷ trọng thao tác × 30 + cron; so với hạn mức Vercel giả định (placeholder `null` ⇒ `UNVERIFIED`).
- Đầu ra markdown có tiêu đề "Dự toán từ giả định — không phải số đo" và cột `basis`.

**Mẫu tài liệu** (trong bundle này, OKF `type: Verification Record`, `status: draft`): `capacity-report.md` (môi trường,
seed, SHA, runtime, vùng, gói compute, pool, cache, tải nền; bảng theo kịch bản × lần chạy (≥ 3 lần cho expected và peak);
so SLO brief §8.1; forecast tháng từ `perf:cost`; mức tải cao nhất đạt lặp lại; mọi ô `BLOCKED (DEC-08)`) và
`rollout-decision.md` (xem dưới). `index.md` của bundle liên kết hai file.

**Quyết định rollout (mẫu).** Thứ tự bật cờ, mỗi bước theo dõi ít nhất một chu kỳ nghiệp vụ phù hợp trước bước sau:
(1) `NUXT_API_PERF_SAMPLE_RATE` nhỏ (đề xuất 0,05, chờ chủ dự án); (2) `NUXT_PUBLIC_PROPERTY_SUMMARY_V2`; (3) áp migration
snapshot v2 rồi `NUXT_DASHBOARD_SNAPSHOT_V2`; (4) `NUXT_BUILDING_FINANCE_SUMMARY`; (5) áp migration quota rồi
`NUXT_AI_CHAT_ENABLED` cùng `NUXT_AI_READ_PILOT` với `NUXT_AI_MODEL_ENABLED=false` (chỉ câu xác định); (6) `NUXT_AI_MODEL_ENABLED=true`. Công tắc tắt
cho từng bước là cờ của bước đó, trừ bước 5; `NUXT_AI_CHAT_ENABLED=false` tắt toàn bộ trợ lý và là công tắc tắt của bước 5.
`NUXT_AI_CHAT_ENABLED` và `NUXT_AI_READ_PILOT` lên production trong cùng một deploy; không bao giờ tắt `NUXT_AI_READ_PILOT` khi
chat còn bật: khi đó `streamAiChat` (`server/services/ai/chat.ts`) đi vào đường LLM cũ, không xét `NUXT_AI_MODEL_ENABLED`, không
qua quota theo lần gọi provider của PR 07 và route chỉ `requireAuth`. Sửa đường cũ là việc ngoài PR 08 (mục X-6 của rollout). Go khi: V1–V3 PASS, V4 PASS cho migration
của bước, V5 PASS cho BI của bước, không P0 mở, số tải và chi phí của bước không còn BLOCKED, có phê duyệt release riêng.
No-go/quay lui ngay khi sai quyền, sai tiền, gọi model trả phí, hoặc dự toán vượt 95% hạn mức; lỗi hiệu năng ⇒ dừng mở
rộng và đo lại baseline (brief §11). Quay lui = đổi biến môi trường trên Vercel rồi redeploy bản hiện tại (Vercel chỉ áp env cho deployment mới; không cần build code
mới, thời gian quay lui gồm một lần build và deploy), giữ migration đã áp (hàm mới vô hại khi cờ tắt),
không rollback dữ liệu bằng backup. Checklist chủ dự án gom nguyên văn mọi mục PENDING trong verification PR 02–07, mỗi mục
dẫn về mục gốc.

### Đánh đổi PR 07 được giữ lại (ghi vào rollout, không sửa)

- **F-1.** Trong `streamPilotTurn` (`server/services/ai/pilot-chat.ts`), phản hồi `ok` đầu tiên của lượt ghi circuit thành công
  và đặt lại bộ đếm lỗi; lỗi ở bước sau (sau bước tool) vẫn được ghi ở cuối lượt nhưng bộ đếm chỉ lên 1, nên provider chỉ
  lỗi ở bước sau không bao giờ đạt ngưỡng 5 để mở circuit. Chi phí bị chặn bởi quota theo lần gọi (40/ngày, 15/phút,
  10/người/ngày), nên hậu quả xấu nhất là tiêu hết quota ngày cho lượt thất bại. Theo dõi: tỷ lệ `ai.request` `failed` có
  `sent > 0`; quá 20% trong một ngày (ngưỡng đề xuất, chờ chủ dự án) ⇒ tắt `NUXT_AI_MODEL_ENABLED`.
- **M-3 (đã sửa 23/12/2026, sau PR 08).** Trước đó câu occupancy toàn phạm vi chỉ kiểm `rooms.read` trước khi đọc
  `getDashboardSummary`. Nay kiểm thêm `dashboard.read`, có test; không role hiện tại nào đổi hành vi.

### Quyết định của người lập plan (chờ chủ dự án xác nhận)

- Guard runner tải đòi `PERF_PRODUCTION_DB_REF` và `PERF_LOAD_DB_REF` khác nhau, cộng `NUXT_NONPROD_DB_REF` khớp. Sai (quá chặt):
  người chạy phải đặt thêm hai biến; chi phí nhỏ. Sai theo hướng lỏng mới nguy hiểm, nên chọn chặt.
- Runner chỉ GET; kịch bản ghi `runnable: false`. Sai: cần PR sau cho bài cuối tháng; không mất gì trong PR này.
- Node thuần, một tiến trình, closed-loop mặc định và open-loop tùy chọn; không file k6. Sai: ở 100 VU một tiến trình Node có
  thể tự thành nút cổ chai, khi đó báo cáo phải ghi CPU máy chạy; có thể thêm k6 sau khi chủ dự án duyệt dependency.
- Lát AI chỉ `GET /api/ai/suggestions`. Sai: số tải AI không gồm đường LLM; đường LLM bị quota 15/phút chặn nên không phải nút tải.
- Giá chưa biết là `UNPRICED`, không 0. Sai: báo cáo có nhiều ô chưa có giá; đúng tinh thần free-first DEC-02.
- Hai mẫu nằm trong bundle change, không ở `docs/development/`; chuyển khi promote. Sai: dời file, chi phí nhỏ.
- Thêm `NUXT_PUBLIC_PROPERTY_SUMMARY_V2` và `NUXT_AI_CHAT_ENABLED` vào danh sách công tắc ngoài năm cờ chủ dự án nêu.

### BLOCKED và PENDING

- BLOCKED (DEC-08): mọi lần chạy `perf:load run`; p50/p95/p99, RPS, điểm bão hòa, thời gian phục hồi, egress đo được; ô số của `capacity-report.md`.
- PENDING (DEC-09): usage và hạn mức thật của Supabase, Vercel, OpenRouter; giá model; tính hợp lệ Vercel Hobby (DEC-07).
- PENDING chủ dự án: quyết định go/no-go từng bước trong `rollout-decision.md`; các mục PENDING của PR 02–07 gom trong checklist.
- BLOCKED (DEC-11): mọi thay đổi bố cục.

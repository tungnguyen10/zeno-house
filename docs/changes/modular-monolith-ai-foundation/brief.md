---
type: change-brief
title: "ZENO House V2 — Free-first, AI-ready, Incremental Modular Monolith"
status: draft
version: "2.1"
date: "2026-12-19"
---

# ZENO House V2 — Free-first, AI-ready, Incremental Modular Monolith

**Brief kỹ thuật 2.1 · 19/12/2026 · Phạm vi chốt để lập kế hoạch và chia PR**

Bản lưu nguyên văn của brief do chủ dự án cung cấp ngày 20/12/2026. Thiết kế triển khai nằm ở
[design.md](./design.md); khi hai tài liệu khác nhau, quyết định ghi trong design.md §11 được ưu tiên.

| Mốc | Giá trị |
|---|---|
| Nền đối chiếu | [develop và main cùng SHA 4e3c8c4a](https://github.com/tungnguyen10/zeno-house/commit/4e3c8c4ae4ad6304fb9d01b6872f63eccbb8ba6b), release v1.1.3 |
| Kế thừa | Brief 10/12/2026 tại 2faa2bcd, V2 Optimization, ZS-01–12, RG-01–25 và các capability đã chấp nhận |
| Thí điểm | Building Intelligence cho Dashboard, Building Detail và Trợ lý ZENO chỉ đọc |
| Quyết định triển khai | Bắt đầu bằng MM-00. Chưa duyệt giao diện cuối, thay đổi DB thật, bật AI production, mua dịch vụ hay phát hành |
| Mục tiêu chi phí | Chi phí định kỳ tăng thêm 0 USD khi đủ điều kiện. Claude đọc CCCD là ngoại lệ trả phí duy nhất trong thiết kế |

## 1. Quyết định kiến trúc

Giữ một ứng dụng Nuxt 4/Nitro và một PostgreSQL dùng chung trên Supabase. Chuyển dần từng nghiệp vụ sang module có chủ sở hữu dữ liệu rõ ràng. UI, AI và worker gọi cùng quy tắc nghiệp vụ. Quyền thực thi phụ thuộc người dùng, tài nguyên, phạm vi tòa và kênh truy cập.

**Phép thử đầu tiên** là chủ nhà thấy 14/16 phòng đang thuê trên Dashboard, mở đúng tòa, hỏi trợ lý và nhận cùng kết quả tại cùng thời điểm. Khi bấm khoản nợ tháng 10 từ Dashboard tháng 12, người dùng đến đúng hóa đơn tháng 10. Khi hết quota AI, hai thao tác này vẫn hoạt động.

| Giữ | Thay đổi trong V2 | Hoãn đến khi có số đo |
|---|---|---|
| Nuxt, Nitro, API route, design system, PWA | Tách use case công khai, gom định nghĩa chỉ số, lọc theo quyền | Viết lại UI toàn hệ thống |
| Auth, RLS, RPC, PostgreSQL và Storage | Lập bản đồ writer, kiểm tra grant, thử giao dịch đồng thời | DB riêng mỗi module, đổi nền tảng dữ liệu |
| AI SDK, registry, xác nhận, telemetry hiện có | Định tuyến câu hỏi, hạn mức theo lần gọi, kết quả có nguồn | Thêm nền tảng agent, vector DB |
| Worker, cron, queue và backup ngoài hệ thống | Theo dõi độ trễ, chi phí, khôi phục, retry | Microservices, Redis, Kafka, dịch vụ giám sát trả phí |

Lợi ích kỳ vọng là giảm logic trùng, dễ kiểm tra quyền, giảm số lần truy vấn và tiền xử lý dữ liệu. Việc thêm một lớp gọi hàm không tự tăng tốc. Mỗi thay đổi hiệu năng phải có phép so sánh với cùng dữ liệu, quyền, vùng và tải.

## 2. Hiện trạng và mức bằng chứng

| Phạm vi | Bằng chứng tại thời điểm chốt | Cách sử dụng |
|---|---|---|
| Source và CI | [CI 50323032832](https://github.com/tungnguyen10/zeno-house/actions/runs/50323032832) đã qua knowledge, lint, typecheck, test | Dùng làm mốc hồi quy. Chưa chứng minh quyền trên DB đích, tải thực hay phiên bản đang phục vụ người dùng |
| Recovery | [Backup theo lịch](https://github.com/tungnguyen10/zeno-house/actions/runs/50403640652) thành công. [Drill 18/12](https://github.com/tungnguyen10/zeno-house/actions/runs/50319539899) ở b8468b89 qua 106/106 kiểm tra | R-013 đã đóng theo tiêu chí cũ. Một phút là thời gian bước khôi phục tự động. Giữ kiểm tra toàn dịch vụ ở G16/G18 |
| Tenant isolation | R-019 còn mở trong risk register. Có bằng chứng lịch sử quyền manager vượt phạm vi qua truy cập trực tiếp | Chặn mở rộng manager và công cụ AI chịu ảnh hưởng cho đến khi xác minh lại. Chưa kết luận trạng thái cloud hiện tại |
| Billing | Có closeAtomic, reopenAtomic, unissueAtomic và RPC thanh toán có operation ID | Giữ logic đã có. Thử race, replay, đối soát, audit và các đường đi chưa sử dụng chung RPC |
| AI | 14 policy gồm 5 đọc và 9 lập kế hoạch. Có gate quyền và tính năng | Kiểm tra tool thực sự được bật theo môi trường. Số policy không tương đương số quyền production |
| Performance | Có Server-Timing, round-trip, log chậm/5xx, cache Dashboard 20 giây theo instance | Thiếu phân phối đầy đủ, giới hạn tải, forecast chi phí, đo worker và nhận dữ liệu stream đến cuối |
| UX | Prototype riêng dùng 3 tòa, 48 phòng, 42 đang thuê, 4 trống, 2 bảo trì | Dữ liệu mẫu cho test và review. Màu, minh họa, bố cục còn chờ duyệt |

Bản này tổng hợp review theo các đường đi trọng yếu. MM-00 còn phải kiểm kê toàn repo. Bỏ các tỷ lệ 65/25/10 và điểm maturity khỏi tiêu chí nghiệm thu vì chưa có mẫu số đáng tin cậy.

## 3. Sơ đồ đích và chính sách phụ thuộc

```mermaid
flowchart TD
  UI["Dashboard và Portal"] --> API["Nitro API"]
  Chat["Trợ lý ZENO"] --> API
  API --> Auth["Danh tính và phạm vi"]
  Auth --> Use["Use case công khai"]
  Auth --> Route["Định tuyến AI"]
  Route --> Rules["Truy vấn xác định"]
  Route --> Budget["Hạn mức và lọc dữ liệu"]
  Budget --> LLM["Model miễn phí"]
  LLM --> Tools["Kiểm tra tool và đối số"]
  Rules --> Use
  Tools --> Use
  Worker["Worker có quyền giới hạn"] --> Use
  Use --> Query["Truy vấn theo phạm vi"]
  Use --> Cmd["Lệnh đã kiểm tra quyền"]
  Query --> DB[("PostgreSQL")]
  Cmd --> Tx["RPC giao dịch và audit"]
  Tx --> DB
  Tx --> Jobs["Hàng đợi sau commit"]
  Jobs --> Worker
  Auth --> OCR["OCR tùy chọn có ngân sách"]
  OCR --> Claude["Claude Vision"]
  Claude --> Draft["Bản nháp để người dùng kiểm tra"]
  Draft --> API
```

Mũi tên từ model chỉ biểu diễn đề nghị gọi tool. Với lệnh nhạy cảm do AI đề xuất, server tạo bản xem trước và chỉ chạy sau bước xác nhận riêng tại mục 7. OCR chỉ điền bản nháp. Hàng đợi chỉ dùng khi có tác vụ hậu xử lý.

### Phân công dữ liệu đề xuất

| Module | Sở hữu logic ghi | Giao diện tiêu biểu | Ràng buộc |
|---|---|---|---|
| Identity & Access | Tài khoản, role, gán quyền và thu hồi | resolveContext, authorize | Không lấy role từ model hay body |
| Property | Tòa, phòng, cấu hình tòa | getBuildingSummary, listRooms | Một quy tắc trạng thái phòng, nhận thay đổi qua use case |
| Tenancy | Hồ sơ khách, xác minh, liên kết danh tính | searchTenants, verifyIdentity | Tách hồ sơ cá nhân khỏi lịch sử thuê, hạn chế PII |
| Leasing | Hợp đồng, người ở cùng, gia hạn, trả phòng | renewLease, previewCheckout | Bảo toàn chuỗi hợp đồng và khoảng cư trú |
| Utilities | Công tơ, chỉ số, thay đồng hồ, điều chỉnh | getMeterStatus, recordReading | Giữ nguồn và lý do thay đổi |
| Billing | Kỳ, snapshot giá và phí, hóa đơn | previewCharges, issueInvoices, closePeriod | Không tự ghi khoản thu |
| Finance | Thu, phân bổ, tiền cọc, hoàn tiền và đối soát | recordPayment, getHeldFunds | Ghi một lần, đối soát được từng khoản |
| Operations | Chi phí, quỹ, chia lợi nhuận, báo cáo | getPortfolioSummary, listOverdue | Dùng read model được duyệt, không sửa số gốc |
| Documents | Mẫu, phiên bản, file, quyền tải | issueDocument, getDownload | Gắn tài liệu với snapshot hợp đồng |
| Notifications | Đăng ký thiết bị, gửi, retry, chống trùng | enqueueDelivery, getDeliveryState | Kiểm tra người nhận tại thời điểm gửi |

Tên hàm là hợp đồng đề xuất. MM-00 đối chiếu từng tên với implementation đang có. AI là kênh điều phối. Audit, quan sát hệ thống, DB client và provider adapter là hạ tầng dùng chung.

### Cách chuyển một nghiệp vụ

1. Chốt actor, dữ liệu trả về, quyền, lỗi và tác động tài chính. Viết characterization test cho hành vi đúng và test tái hiện lỗi riêng.
2. Giữ API cũ. Tạo điểm vào tối thiểu, ví dụ `server/modules/property/index.ts`, ban đầu gọi service hiện có. Không tự gọi HTTP giữa các module trong cùng tiến trình.
3. Đổi từng caller sang điểm vào mới. So sánh đầu ra truy vấn trên fixture, chỉ có một đường ghi chính thức. Không chạy song song hai lệnh ghi để so sánh.
4. Cho phép truy vấn tổng hợp đọc nhiều domain qua view/RPC có owner, cột, phạm vi và ngân sách truy vấn rõ ràng. Giao dịch nhiều domain dùng một workflow điều phối và một transaction khi cùng bất biến.
5. CI kiểm tra alias, auto-import, import động, vòng phụ thuộc, gọi repository nội bộ và writer ngoài danh sách. Ngoại lệ cũ có owner, lý do và hạn gỡ. Chặn vi phạm mới.
6. Chuyển caller cuối, đo lại, rồi gỡ đường tương thích khi không còn nơi dùng. Nếu lỗi, tắt cờ và quay về đường tương thích an toàn đã kiểm thử.

## 4. Các khoảng trống cần quản lý

Dùng mã MM-G01–24 tương ứng G01–24 trong review. Giữ nguyên R-xxx của repo. P0 chặn phát hành phạm vi liên quan. P1 phải xử lý hoặc có quyết định chấp nhận cụ thể trước khi mở rộng. P2 theo dõi sau pilot, trừ khi gây sai số hoặc lộ dữ liệu.

| Mã | Mức | Khoảng trống và bằng chứng cần để đóng |
|---|---|---|
| MM-G01 | P1 | Boundary chưa được kiểm kê. CI không có vi phạm mới, phạm vi hoàn thành không còn vòng phụ thuộc |
| MM-G02 | P1/P0 tiền | Ghi xuyên module. Liệt kê từng writer TS, SQL, trigger, RPC, job và owner |
| MM-G03 | P0 | R-019. Đường truy cập trực tiếp và qua API đều không trả dữ liệu ngoài quyền. Xác minh trên DB đích |
| MM-G04 | P0 | DB dùng chung. Chứng minh không phát sinh ghi hoặc gửi đến người thật từ môi trường thử |
| MM-G05 | P0 | Tiền và hợp đồng. Race, replay, đối soát D-11, audit và rollback đạt |
| MM-G06 | P1 | Tool đang gọi service nội bộ. Pilot chỉ qua điểm vào công khai |
| MM-G07 | P1/P0 phí | Quota theo lượt chat. Kiểm thử từng lần gọi, retry, lỗi, đồng thời và model ngoài danh sách |
| MM-G08 | P0 OCR | Qua review dữ liệu, đơn giá, ngân sách và benchmark CCCD giả lập trước khi bật |
| MM-G09 | P1 | Chưa có baseline tải. Có p50/95/99, RPS, lỗi, payload và chi phí cho từng luồng |
| MM-G10 | P1 | Worker có giới hạn batch, retry, khóa có thời hạn và báo cáo độ trễ |
| MM-G11 | P0 | PWA không hiện dữ liệu người trước khi logout, đổi tài khoản, offline hoặc mất quyền |
| MM-G12 | P0 thương mại | Xác minh gói và điều khoản hosting cho mục đích sử dụng thực tế |
| MM-G13 | P2 | Đồng bộ tài liệu D-11, timeout và trạng thái tính năng với source và cấu hình chạy |
| MM-G14 | P1 | Ngăn truy vấn nhân theo số phòng hoặc số tòa. So sánh query budget trước/sau |
| MM-G15 | Đã đóng | Backup theo lịch trên main đã thành công. Theo dõi tuổi bản sao cuối cùng |
| MM-G16 | P1 | Manifest có thể bỏ sót thiếu bảng hoặc thiếu một phần file. Test lỗi có chủ đích phải phát hiện được |
| MM-G17 | P1 | Đo egress DB và Storage trước nén, tách khỏi traffic ứng dụng |
| MM-G18 | P1 | Khôi phục Storage và kiểm tra quyền tải file, auth, hợp đồng, hóa đơn đầu cuối |
| MM-G19 | P1 | Building Detail thiếu occupiedRooms. Không dùng 0 khi chưa có dữ liệu |
| MM-G20 | P1 | Dashboard lặp hóa đơn theo tòa. Gom một lượt và đo payload snapshot |
| MM-G21 | P1 | Tìm hợp đồng có thể ghép 800 UUID vào URL. Thử query rộng, không mất kết quả hoặc sai scope |
| MM-G22 | P1 | Scope hiển thị và báo cáo khác nhau. AI báo cáo dùng cùng phạm vi với Dashboard |
| MM-G23 | P2 | Danh sách AI giới hạn 100 tòa. Có phân trang và aggregate riêng cho tổng |
| MM-G24 | P1 | Cache giữa nhiều instance. Kiểm thử ghi ở A, đọc ở B và thu hồi quyền |

**Lỗi cần sửa cùng pilot** — Dashboard gom công nợ nhiều kỳ nhưng gắn kỳ hiện tại cho đường dẫn. Sửa cả truy vấn lẫn điều hướng. Không coi việc sửa nhãn là đủ để đóng lỗi.

## 5. Pilot Building Intelligence

**Câu chuyện người dùng.** Owner so sánh nhiều tòa, chọn một tòa và xem phòng cần xử lý. Manager chỉ thấy tòa được giao. Trợ lý trả cùng kết quả khi câu hỏi sử dụng cùng phạm vi. Tenant tiếp tục xem thông tin cá nhân và hóa đơn hợp lệ trên Portal, không có quyền xem bản tổng hợp quản trị.

### 5.1. Từ hiện trạng sang thiết kế mới

| Bề mặt | Hiện trạng cần sửa | Hành vi đích |
|---|---|---|
| Dashboard | Số liệu theo nhiều phạm vi, đường dẫn overdue có thể trỏ nhầm kỳ | Hiển thị đã thu, còn phải thu, việc ưu tiên và bảng từng tòa. Lọc theo tòa cập nhật toàn bộ khối thuộc bộ lọc |
| Building Detail | Hero thiếu prop, mặc định 0 | Ưu tiên tỷ lệ lấp đầy, tình trạng phòng và việc cần xử lý theo tòa. Truy cập phòng theo tầng hoặc danh sách khi thiếu tầng |
| Trợ lý | Gợi ý cố định, danh sách tòa giới hạn | Gợi ý theo màn hình và quyền. Câu trả lời kèm phạm vi, thời điểm và liên kết kiểm tra |
| Billing | Một thao tác mở kỳ bị giấu. Công nợ chồng lên trạng thái kỳ | Nút Mở kỳ mới theo quyền. Tách giai đoạn khỏi bộ lọc cảnh báo. Không cộng các nhóm giao nhau |
| Portal | Nút thanh toán có thể chỉ mở danh sách | Một hóa đơn mở chi tiết. Nhiều hóa đơn mở danh sách có số lượng. Nhãn khớp hành vi |

Prototype tham chiếu là ZENO-House-Building-Intelligence.html (file riêng của chủ dự án, không có trong repo). Chỉ lấy hành vi đã duyệt. Giữ design token hiện có trong lúc chờ duyệt visual. Không thay toàn bộ sidebar, màu thương hiệu hoặc xóa chức năng cũ theo bản demo.

### 5.2. Hợp đồng dữ liệu đề xuất

```ts
type Occupancy = {
  total: number
  occupied: number
  available: number
  maintenance: number
  other: number
  rate: number | null
}
type BuildingSummary = {
  buildingId: string
  asOf: string
  dataScope: 'real' | 'qa' | 'all'
  period: string
  occupancy: Occupancy | null
  finance?: {
    openingBalanceVnd: number
    netBilledVnd: number
    netCollectedVnd: number
    closingBalanceVnd: number
    overdueVnd: number
    overdueCount: number
  }
}
```

- Server phân giải actor và tập tòa được phép. Phạm vi do client yêu cầu chỉ có thể thu hẹp quyền. Tách quyền đọc tài chính khỏi quyền xem phòng. Nếu không có quyền tài chính, bỏ toàn bộ trường finance.
- Sử dụng cùng tập phòng hợp lệ với Dashboard. Trạng thái chiếm dụng theo nguồn chuẩn đã đối chiếu vòng đời hợp đồng. Không đếm roommate thành phòng mới. Không tự sửa dữ liệu lệch khi đọc.
- Quy ước pilot theo mockup là occupied / total, có tính phòng bảo trì trong mẫu số. Với nhiều tòa, cộng tử số và mẫu số trước khi chia. Không lấy trung bình các tỷ lệ. Tổng bằng 0 thì rate là null. Trạng thái chưa phân loại vào other và phát cảnh báo dữ liệu.
- Tiền VND dùng số nguyên trong giới hạn an toàn. Nếu schema có thể vượt giới hạn, truyền chuỗi thập phân và xử lý chính xác ở server. Hiển thị làm tròn chỉ tại UI. Ngày nghiệp vụ dùng Asia/Ho_Chi_Minh, đối chiếu logic UTC hiện có ở ranh giới ngày và năm.
- Đối soát cuối kỳ bằng đầu kỳ + phát sinh ròng − thực thu ròng. Từng điều chỉnh, hoàn trả và bù trừ có đúng một nơi ghi nhận. Loại hóa đơn hủy, ngăn đếm hai lần hóa đơn thay thế. Cọc chưa phân bổ không phải doanh thu.
- Còn phải thu gồm dư nợ hợp lệ chuyển sang kỳ và phát sinh chưa thu. Quá hạn là tập con theo ngày đến hạn và quy tắc gia hạn hiện hành. Không cộng quá hạn lần thứ hai. Đặt nhãn khác cho tỷ lệ thu của riêng hóa đơn tháng và tỷ lệ thu trên tổng phải thu.
- Báo cáo doanh thu năm giữ phạm vi năm. Danh sách nợ chưa thanh toán phải xét cả kỳ trước năm nếu còn nợ. Nếu nguồn chưa hỗ trợ, hiện rõ phạm vi và chưa nghiệm thu tổng nợ toàn thời gian.
- Trường hợp tải lỗi, thiếu quyền, dữ liệu rỗng và giá trị 0 là bốn trạng thái khác nhau. Trả timestamp và khóa lọc để tái tạo tập kết quả. Khi dữ liệu thay đổi giữa hai màn hình, thông báo và cho tải lại.

### 5.3. Fixture chuẩn để nghiệm thu

| Tòa mẫu | Tổng | Thuê | Trống | Bảo trì | Đã thu (₫) | Còn thu (₫) | Quá hạn (₫) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Vĩnh Tân | 16 | 14 | 1 | 1 | 52.500.000 | 6.200.000 | 3.200.000 |
| Thảo Điền | 12 | 10 | 2 | 0 | 30.000.000 | 7.000.000 | 3.500.000 |
| Bình Thạnh | 20 | 18 | 1 | 1 | 42.000.000 | 5.000.000 | 2.800.000 |
| Tổng | 48 | 42 | 4 | 2 | 124.500.000 | 18.200.000 | 9.500.000 |

Kết quả chuẩn ngày 19/12/2026 là lấp đầy 87,5%, tổng phải thu 142.700.000 ₫, tỷ lệ đã thu 87,2% sau làm tròn. Có 6 hóa đơn chưa trả đủ, trong đó 3 quá hạn. Đây là fixture riêng, không gắn với người thuê thật.

| Test | Thao tác | Kết quả bắt buộc |
|---|---|---|
| BI-01 | Chọn Vĩnh Tân ở Dashboard, mở tòa, hỏi AI | 14/16 đang thuê, 1 trống, 1 bảo trì. Cùng phạm vi, mốc thời gian và cách tính |
| BI-02 | Bấm cảnh báo 3 hóa đơn quá hạn | Một thao tác tới đúng 3 dòng, tổng 9.500.000 ₫. Phòng 101 Vĩnh Tân mở kỳ 10/2026, còn 3.200.000 ₫ |
| BI-03 | Chọn tòa rồi đổi quyền hoặc bị gỡ khỏi tòa | Không lộ tên, số liệu, số lượng hay gợi ý cũ qua API, cache, deep link, AI |
| BI-04 | Tòa chưa có phòng, trạng thái lạ, lỗi tải, thiếu quyền | Không hiện tỷ lệ giả hoặc biến lỗi thành 0. Bộ lọc và nút thử lại hoạt động |
| BI-05 | Tòa QA, tòa ẩn, nhiều tòa trùng tên, trên 100 tòa | Không lẫn QA mặc định. Hỏi lại nếu mơ hồ. Tổng không bị cắt theo trang |
| BI-06 | Nợ tháng 12 sang tháng 1, thanh toán một phần, hóa đơn hủy và phát hành lại | Dư nợ và chi tiết khớp. Không lệch do đổi năm hoặc múi giờ |
| BI-07 | Dùng chuột, bàn phím, cảm ứng, quay lại từ phòng | Giữ bộ lọc, vị trí và focus. Phân biệt bằng chữ ngoài màu. Kiểm tra 360, 390, 768, 1024 và 1440 px |
| BI-08 | API AI hết quota, timeout hoặc tắt | Không chặn Dashboard, phòng, báo cáo, nhập tay. Câu hỏi xác định vẫn cho kết quả có nguồn |

## 6. An toàn dữ liệu và tài chính

### 6.1. Quyền truy cập

| Actor | Kiểm tra được phép | Kiểm tra bị từ chối |
|---|---|---|
| Admin | Đúng capability, dữ liệu thật mặc định. Chuyển QA khi có quyền | Không mặc định lấy cả QA. Kiểm tra role đặc biệt theo policy repo |
| Owner | Tòa sở hữu hoặc được phân công, role và quyền chi tiết | Tòa khác kể cả truy vấn tổng hợp, tải file hoặc URL đã lưu |
| Manager | Chỉ tòa được gán, hành động tùy capability hiện hành | Quyền đã thu hồi, chức năng tài chính ngoài quyền, đọc trực tiếp vượt phạm vi |
| Tenant và roommate | Tài liệu, hóa đơn, thông báo đủ điều kiện theo quan hệ hợp đồng | Dữ liệu người khác, tòa cũ ngoài thời hạn được phép, lịch sử không liên quan |
| Worker | Tập job cần xử lý, quyền chuyên biệt, audit được | Không dùng danh tính admin giả hoặc tin payload chưa kiểm tra |

- Mỗi use case có test qua UI/API, tool và quyền DB tương ứng. Với service-role, kiểm tra quyền tại service và ràng buộc tài nguyên xuống query/RPC. Rà grants, RLS, view, function, Storage và đường trực tiếp với tài khoản thử độc lập.
- R-019 chỉ đóng khi có bằng chứng cho manager một tòa, nhiều tòa, không được gán, vừa bị đổi quyền và phiên cũ sau thu hồi. Xác minh cơ chế chặn phiên cũ và khoảng trễ còn lại theo chính sách đã duyệt. Không dựa vào ẩn nút.
- Xem DB dev/prod như đang dùng chung cho đến khi xác nhận cách ly. Không load test, nhân bản CCCD, gửi push/email thật hoặc chạy mutation thử trên DB dùng chung. Môi trường không rõ danh tính DB phải từ chối ghi thử. QA dùng dữ liệu giả và adapter outbound giả.
- PWA chỉ cache tài nguyên công khai phù hợp. Xóa dữ liệu cá nhân theo phiên khi logout, đổi user, mất quyền. Kiểm tra back/forward, offline, service worker cũ và hai tab.
- Migration theo hướng mở rộng tương thích. Lưu định nghĩa SQL trước thay đổi, test trong transaction rollback ở môi trường phù hợp. Không tự repair lịch sử, backfill, db push hay đổi grant trên cloud theo brief.

### 6.2. Bất biến nghiệp vụ và thử lỗi

| Luồng | Tình huống cần chạy | Điều kiện đạt |
|---|---|---|
| Gia hạn | Hai hợp đồng kết thúc cùng tháng, bàn giao phòng, hợp đồng kế tiếp có roommate | Không mất người ở cùng, không tính hai lần khoảng thuê hoặc chuyển số dư sai |
| Điện nước | Thay đồng hồ, thiếu chỉ số, chỉnh chỉ số sau phát hành | Phân đoạn tiêu thụ đúng, lưu nguồn và lý do, giữ snapshot đã phát hành |
| Billing | Hai phiên phát hành, chốt khi đang thu, mở lại, hủy phát hành | Trạng thái, accrual, thanh toán và audit nhất quán. Không commit nửa chừng |
| Thu tiền | Retry sau mất phản hồi, batch lặp, cùng khóa khác payload, hai phiên cùng thu | Cùng yêu cầu trả cùng kết quả. Payload khác bị từ chối. Không thu trùng hoặc vượt số dư |
| Cọc D-11 | Đóng thiếu cọc, gia hạn nối tiếp, đã khấu trừ hoặc hoàn một phần | Số đang giữ = min(cọc cam kết, thực nhận trên chuỗi) − đã phân bổ − đã hoàn. Không hoàn vượt số còn giữ. Số âm phải điều tra |
| Tài liệu và thông báo | Thiếu template khi phát hành, lỗi email sau commit, roommate hợp lệ, job lặp | Kiểm tra DOCX khi phát hành, gửi đúng người và chống trùng. Lỗi gửi không tạo lại hóa đơn |
| Báo cáo | Doanh thu và dòng tiền khác kỳ, phần chia nhiều owner, quỹ dự phòng | Đối soát sổ và tổng chia theo quy tắc đã chốt. QA không đi vào số thật |

## 7. Trợ lý AI và OCR

### 7.1. Luồng xử lý

1. Xác thực, xác định role, màn hình, tòa và kỳ. Kiểm tra quyền từ server trước khi gợi ý tool. Không dùng nội dung chat để nâng quyền.
2. Với câu hỏi xác định như phòng trống, hóa đơn quá hạn, chỉ số thiếu hoặc hợp đồng sắp hết hạn, gọi truy vấn có kiểu dữ liệu và dựng câu trả lời bằng template. Nếu thiếu tòa hoặc kỳ thì hỏi lại. Không mặc định có khả năng hiểu mọi cách diễn đạt.
3. Chỉ dùng LLM miễn phí khi cần diễn giải. Chuyển context tối thiểu, loại PII, dữ liệu định danh, ảnh CCCD, URL riêng tư và số tài khoản. Nếu không thể làm sạch thì xử lý nội bộ hoặc từ chối gửi.
4. Tool sử dụng allowlist theo intent và capability. Xác thực schema, giới hạn số dòng, thời gian và số bước. Kết quả có asOf, phạm vi, total, hasMore và liên kết nội bộ được phân quyền. Dùng SQL/domain để tính tiền.
5. Với yêu cầu ghi, trả bản xem trước gồm đối tượng, tòa, kỳ, chênh lệch, cảnh báo và thời hạn. Lưu plan gắn actor, payload, version và khóa idempotency. Chỉ endpoint xác nhận đã xác thực mới được chạy. Đọc lại quyền và version trước commit. Nếu đã đổi thì tạo preview mới. Lời đồng ý trong chat không đủ.
6. Lưu thông tin vận hành đã làm sạch. Khi lỗi quota hoặc model, dừng retry theo deadline và đưa về thao tác thủ công. Có công tắc riêng cho model, tool ghi và OCR.

### 7.2. Ngân sách đề xuất cho pilot

| Thông số | Quyết định cho pilot |
|---|---|
| Assistant | Chỉ model được xác nhận miễn phí. Chặn model tính phí ở primary, fallback và provider thay thế. Cấu hình sai thì tắt đường LLM |
| Hạn mức chung | 40 request gửi provider/ngày, 15/phút, chia sẻ nguyên tử giữa instance. Giữ hạn mức từng người dùng để chống chiếm quota |
| Cách đếm | Giữ chỗ ngay trước từng HTTP request ra ngoài. Tính request thất bại, retry và fallback gửi lại. Đối chiếu số provider ghi nhận. Không giả định 1 chat = 1 request |
| Thời gian | Thử 3 bước, 600–1.200 output token, deadline toàn lượt 25 giây trong giới hạn host. Đo trước khi thay mặc định 8 bước và 120 giây của Nuxt |
| Chi phí OCR | Giữ tắt cho đến khi qua điều kiện mục 7.3. Không mua credit để nâng giới hạn Assistant |
| Khi hết quota | Truy vấn xác định và điều hướng tiếp tục hoạt động. Không tự chuyển sang model trả phí |

Với 40 request/ngày và trung bình 2 request/lượt có dùng LLM, ngân sách tương ứng khoảng 20 lượt loại đó mỗi ngày cho toàn hệ thống. Câu trả lời nội bộ không tiêu quota. Mục tiêu thử nghiệm là 70–80% câu hỏi thường gặp được xử lý nội bộ. Đo trên tập đại diện và báo cáo tỷ lệ đúng riêng.

**Bộ đánh giá đề xuất** gồm tối thiểu 60 câu tiếng Việt, chia 6 nhóm đều nhau gồm số liệu, điều hướng, thiếu ngữ cảnh, quyền, lệnh nhạy cảm và lỗi provider. Chạy lại theo role. Yêu cầu 100% đúng số cho câu trả lời xác định, không trả dữ liệu trái phép, không tự ghi, không gọi model tính phí. Báo cáo riêng số câu hỏi lại, câu từ chối an toàn và số lần gọi. Chỉ thử lệnh ghi sau khi pilot đọc đạt và có duyệt riêng theo nhóm lệnh.

### 7.3. Claude đọc CCCD

- OCR tùy chọn. Nhập tay luôn khả dụng. Tách API key, log, endpoint, ngân sách và cờ bật khỏi Assistant. Ảnh và output không đi vào lịch sử chat.
- Trước khi bật, xác minh mục đích, cơ sở xử lý dữ liệu, thông báo cho người dùng, nhà cung cấp, nơi truyền/lưu, thời hạn giữ và quy trình xóa. Giới hạn file, loại dữ liệu, kích thước, quyền xem và URL tải.
- Source có mức mặc định 20 lần/ngày toàn hệ thống, 10 lần/người/ngày, 1 USD/ngày. Đây là tham số trong code. Chưa duyệt chi tiêu thực tế. Đặt thêm trần tháng được chủ dự án duyệt. Thiếu đơn giá, trần tháng hoặc không đủ dự phòng thì từ chối gọi.
- Dự trù đồng thời theo chi phí tối đa của request, gồm ảnh, input, output và retry. Đối soát usage sau phản hồi. Timeout chưa rõ phí giữ khoản dự phòng đến khi đối soát. Không dùng giá mặc định khi chưa xác minh model thực tế.
- Benchmark bằng CCCD giả, có ảnh mờ, lóa, xoay và thiếu mặt. Báo cáo tỷ lệ đúng từng trường, lỗi định danh nghiêm trọng, p95 và chi phí/lượt. Không tự liên kết danh tính từ OCR. Người dùng kiểm tra và xác nhận trước khi lưu.

## 8. Performance & Capacity Engineering

### 8.1. Đo trước khi tối ưu

Tách thời gian trình duyệt, API, DB, Storage, mạng và provider. Tái sử dụng telemetry hiện có. Ghi route template, request ID, cold/warm, p50/p95/p99, RPS hoàn thành, lỗi, 429, timeout, DB round-trip, CPU, RAM, khóa, bytes và độ trễ job. Phân biệt round-trip với số câu SQL, kích thước response với egress nhà cung cấp, thời gian gửi header với thời gian kết thúc stream. Log chậm và 5xx riêng lẻ không đủ để tính p95. Giữ mẫu đại diện, giới hạn retention, không ghi URL chứa định danh hoặc nội dung CCCD.

| Nhóm | Mục tiêu đề xuất tại tải dự kiến và cao điểm |
|---|---|
| Read API thường, tìm tenant | P95 warm ≤ 500 ms |
| Tìm hợp đồng | P95 warm ≤ 700 ms |
| Lệnh ghi chuẩn | P95 ≤ 1.000 ms đến khi commit. Đo bulk, OCR, DOCX và AI riêng |
| Dashboard và Billing workspace | P95 warm ≤ 1.500 ms từng luồng |
| AI nội bộ | P95 ≤ 1.000 ms |
| AI có model | P95 token đầu ≤ 5 giây, câu đơn giản hoàn tất ≤ 15 giây. Báo riêng lỗi nhà cung cấp |
| Lỗi ngoài dự kiến | < 0,5% tại normal, expected và peak. Báo cả thất bại người dùng thấy, bao gồm 429 hoặc timeout |
| UI | LCP ≤ 2,5 giây, INP ≤ 200 ms, CLS ≤ 0,1 tại p75 khi có field data. Gắn nhãn rõ kết quả lab |
| Hồi quy | P95 tăng trên 10% so với mốc tương đương phải điều tra. Kiểm tra cả ngưỡng tuyệt đối |

### 8.2. Tối ưu theo bằng chứng

- **Dashboard.** Thay vòng lọc hóa đơn theo từng tòa bằng gom nhóm một lượt. Microbenchmark cục bộ tại 50 tòa và 18.000 hóa đơn giả cho median 14,698 ms và 0,321 ms cho riêng bước đếm, cùng kết quả trên ba bộ thử. Đo lại toàn API trước khi kết luận. Kiểm tra snapshot SQL thực tế trên DB đích, cột thừa, payload năm, kế hoạch truy vấn và chi phí join.
- **Search.** Ưu tiên giới hạn tòa ngay khi tra ID. Chỉ chạy song song hai lookup nếu quota kết nối cho phép. Khi tìm rộng, dùng RPC phân trang với tham số ở body thay vì URL dài. Kiểm tra dấu tiếng Việt, tên trùng, trên 400 kết quả từng loại, sort ổn định và quyền.
- **Cache.** Dashboard có thể dùng TTL ngắn với asOf. Khóa phải phản ánh scope và version. Không cache chung dữ liệu riêng tư. Kiểm tra quyền trước hit. Thu tiền, hoàn cọc, phát hành và preview phải đọc trạng thái có thẩm quyền. Không thêm Redis nếu chưa chứng minh cần.
- **Worker.** Đo lần chạy trống, tuổi job cũ nhất và tỷ lệ retry. Có thời hạn giữ job, giới hạn batch, backoff, chống gửi trùng, xử lý job lỗi và cảnh báo. Giảm tải tác vụ nền trước khi ảnh hưởng chốt kỳ.

### 8.3. Kịch bản tải

Chỉ chạy trên môi trường tách biệt. Dùng fixture giả cố định, ghi seed, SHA, runtime, vùng, gói compute, cấu hình pool, cache, dữ liệu đầu vào và tải nền. Nếu chỉ có local, công bố kết quả local. Không suy ra năng lực gói cloud từ máy phát triển.

| Fixture | Tòa | Phòng | Hồ sơ | Hóa đơn | Chỉ số |
|---|---:|---:|---:|---:|---:|
| S | 5 | 100 | 300 | 2.400 | 4.800 |
| M | 20 | 500 | 1.500 | 12.000 | 24.000 |
| L | 50 | 1.500 | 5.000 | 36.000 | 72.000 |

Dùng M làm mốc đề xuất, S để kiểm tra nhanh và L để tìm giới hạn dữ liệu. Ghi số dòng thực sự được lọc theo năm và tòa. Tỷ trọng theo thao tác là Portal 35%, Dashboard 15%, Property 10%, Tenant/Contract 10%, Billing 15%, Payment 5%, Meter 5%, AI 5%. Dùng mock provider và chặn gửi ra ngoài. Đo provider thật riêng nếu được phép.

| Bài thử | Tải và thời lượng | Điều cần chứng minh |
|---|---|---|
| Smoke | 5 VU × 5 phút | Fixture, quyền và telemetry đúng |
| Normal | 15 VU × 15 phút | Không lệch nghiệp vụ |
| Expected | 30 VU × 30 phút | Đạt SLO, ghi RPS và số request đang xử lý |
| Peak | 50 VU × 15 phút | Đạt SLO, còn dư tài nguyên |
| Burst | 10 → 50 VU trong 5 phút | Không phát sinh retry hàng loạt, có hồi phục |
| Soak | 20 VU × 2 giờ | RAM, queue, kết nối và latency ổn định |
| Stress | 50 → 100 VU, tối đa 10 phút | Xác định điểm bão hòa, dừng sớm theo điều kiện an toàn |
| Cuối tháng | Phát hành hàng loạt, push và Portal mở cùng lúc | Không sai tiền, không gửi trùng, quyền của roommate đúng |

Đặt nhịp thao tác mẫu 5–10 giây và ghi nhịp thực. 30 VU thực hiện một thao tác mỗi 10 giây, mỗi thao tác 2 API request, tạo khoảng 6 RPS nếu duy trì đúng nhịp. Đối chiếu bằng thử tải theo tốc độ đến cố định để phát hiện suy giảm bị che bởi thời gian chờ. Chạy lặp lại baseline và bản mới ít nhất 3 lần cho expected và peak. Ghi sample count, cold start, dải dao động và lần thất bại.

Dừng ngay nếu có kết nối tài nguyên thật, sai quyền, sai tiền, thao tác lặp gây ghi trùng hoặc vượt ngân sách. Ngưỡng dừng kỹ thuật đề xuất là lỗi > 2% trong 60 giây hoặc hàng đợi tăng liên tục 5 phút. Ghi nhận thời gian phục hồi sau khi giảm tải.

**Báo cáo cuối** phải tách số tài khoản, VU, request đồng thời, RPS và hạn mức tháng. Công bố mức tải cao nhất đạt lặp lại, có dư địa tài nguyên và forecast phù hợp. Chưa có mức bảo đảm 30 hay 50 người đồng thời. Stress 100 VU chỉ mang tính thăm dò.

## 9. Chi phí và khả năng phục hồi

| Dịch vụ | Quyết định và điều kiện |
|---|---|
| [Vercel Hobby](https://vercel.com/legal/terms) | Chỉ dùng khi phù hợp mục đích cá nhân hoặc phi thương mại. Xác minh mục đích sử dụng trước rollout thương mại. Nếu không phù hợp, trình lựa chọn hosting đủ điều kiện và chi phí trước khi chuyển |
| [Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/egress) | Free tham chiếu 5 GB uncached và 5 GB cached riêng. Đo DB, Auth, Storage, egress, compute và quota còn lại của tổ chức. Không cộng hai loại egress thành một quỹ |
| [OpenRouter](https://openrouter.ai/collections/free-models/) | Biến thể :free mặc định 50 request/ngày, 20/phút ở mức cơ bản. Lỗi cũng tiêu quota. Kiểm tra lại model và hạn mức tài khoản tại thời điểm bật |
| Claude OCR | Chi phí biến đổi duy nhất dự kiến. Có dự phòng và trần cứng ở ứng dụng. Tắt nếu chưa duyệt |
| Backblaze B2, GitHub Actions, email, push, cron | Giữ hệ thống đang có. Đo dung lượng theo retention, số thao tác, thời gian chạy, gửi lại và egress. Không giả định miễn phí vô hạn |
| Công cụ đo tải | k6 hoặc tương đương chạy cục bộ với DB thử độc lập. Không mua APM hay thêm dịch vụ bắt buộc |

Đối chiếu nguồn công khai ngày 19/12/2026. Không có dashboard thanh toán thực tế trong đợt rà soát này. Ghi lại plan, kỳ reset, quota toàn tài khoản, phần đã dùng bởi dự án khác và đơn vị tính trước khi xác nhận free-first.

**Dự toán tháng** — Với từng loại quota, cộng mức đã dùng, lưu lượng ngày thường còn lại, ngày cao điểm, tác vụ nền, backup và dự phòng. Đếm đúng một lần mỗi nguồn. Tính egress theo bytes tại bên cung cấp. 100 MB tải mỗi đêm × 30 ngày tương đương 3 GB nếu toàn bộ được tính vào cùng hạn mức. Archive đã nén 19 MB không dùng để suy ngược egress.

- 70% dự báo sử dụng hạn mức → cảnh báo và xác định nguyên nhân.
- 85% → giảm tác vụ không thiết yếu, tối ưu truy vấn, kiểm tra chi phí dự kiến.
- 95% → tắt tùy chọn tiêu tốn tài nguyên, giữ luồng xác thực, tài chính và ngân sách backup. Nếu không đủ, thông báo rủi ro và đưa phương án có chi phí ra quyết định. Không tự nâng gói.
- Mua dịch vụ chỉ khi điều khoản yêu cầu hoặc còn vi phạm SLO/quota sau tối ưu. Báo giá theo tháng, tác động nếu giữ nguyên và phương án rút lui trước khi duyệt.

**Recovery.** Mục tiêu RPO ≤ 24 giờ, RTO toàn dịch vụ ≤ 4 giờ. Dùng tuổi bản backup hợp lệ và thời gian từ khi bắt đầu phục hồi đến khi đăng nhập, xem hợp đồng, đọc hóa đơn và mở file thành công. Cảnh báo khi bỏ lỡ lịch. Giữ bản mã hóa, tách khóa và kiểm tra restore trên stack độc lập mỗi tháng.

Bổ sung test bắt buộc cho manifest thiếu auth.users dù DB đích rỗng, chỉ sao chép được 9/10 file, file sai nội dung nhưng cùng số lượng, dữ liệu thay đổi khi sao lưu. Kiểm tra danh sách object, kích thước, checksum và thời điểm snapshot. Khi phát sinh chênh lệch, đối soát hoặc đánh dấu bản chưa đầy đủ. Không ghi PII, số tiền, dump hay khóa vào log công khai. Chỉ tối ưu backup tăng dần sau khi thử phục hồi được cả chuỗi và file bị xóa.

## 10. Lộ trình MM-00 đến MM-09

Giữ ID theo brief gốc. Thứ tự làm việc do phụ thuộc quyết định. MM-02 và MM-03 có thể làm song song khi đã có kiểm kê ban đầu. MM-06 diễn ra cùng từng lát cắt.

| ID | Đầu ra và người phụ trách đề xuất | Điều kiện chuyển tiếp |
|---|---|---|
| MM-00 | Tech lead lập baseline, inventory, biểu đồ phụ thuộc, bản đồ writer và quota | SHA mới, mẫu số, đường dẫn bằng chứng, danh sách chưa rõ và owner |
| MM-01 | Backend tạo public API tối thiểu và CI kiểm tra biên module | Không vi phạm mới. Chứng minh tương thích trên Property |
| MM-02 | Security, Finance và Ops kiểm tra R-019, shared DB, D-11 và recovery | Bằng chứng âm tính, race và replay cho phạm vi mở. P0 chưa đạt chặn phần liên quan |
| MM-03 | QA và Platform chuẩn bị fixture, telemetry, harness, forecast | Có baseline hoặc đánh dấu BLOCKED cho môi trường chưa tách |
| MM-04 | Domain owner chuyển lần lượt A Property, B Tenancy/Leasing/Documents, C Utilities/Billing/Finance, D Operations/Notifications | Mỗi phần đạt parity, quyền, hiệu năng và rollback. Không chờ chuyển hết để bắt đầu AI đọc |
| MM-05 | AI owner thực hiện A đọc theo ngữ cảnh, B preview và xác nhận theo nhóm. OCR tách biệt | A cần MM-04A, quyền và quota. B cần module đích, kiểm tra lệnh và duyệt riêng |
| MM-06 | Kỹ sư từng module tối ưu theo profile | So sánh trước/sau, giữ đúng số và chi phí |
| MM-07 | QA chạy tải, stress, soak, cuối tháng và forecast | Báo cáo mức tải bền vững cùng giới hạn và điều kiện vận hành |
| MM-08 | Ops và chủ sản phẩm thực hiện rollout hạn chế | Recovery, điều khoản, chi phí, cờ tắt, kiểm tra browser và duyệt phát hành |
| MM-09 | Tech lead gỡ shim, đóng bằng chứng và đồng bộ docs | Không còn caller cũ, không có vòng phụ thuộc trong phạm vi, ghi rõ ngoại lệ còn lại |

### Backlog đầu tiên có thể giao ngay

| PR dự kiến | Việc giao | Nghiệm thu |
|---|---|---|
| 01 · MM-00 | Kiểm kê chỉ đọc, phân loại Keep / Wrap / Refactor / New, đối chiếu ticket hiện có | Có đủ đường đi Dashboard → RPC, Detail → phòng, Assistant → tool và bảng quyền |
| 02 · MM-02 | Test quyền, thu hồi, QA, file và regression manifest | Có ca đỏ trước sửa, bằng chứng môi trường độc lập và trạng thái cloud tách riêng |
| 03 · MM-03 | Fixture BI, đo Dashboard, Detail và truy vấn công nợ | Có baseline, lệnh lặp lại và dữ liệu đã làm sạch |
| 04 · MM-01/04A | Property summary, sửa occupancy, test biên, giữ API cũ | BI-01, 03, 04, 05 đạt. Không thay đổi tài chính |
| 05 · MM-04A/06 | Sửa drill-down overdue, gom đếm, đo payload | BI-02, 06 đạt và không làm chậm đường đọc khác |
| 06 · MM-04A UX | Áp bố cục đã duyệt, giữ thao tác cũ và bộ lọc, kiểm tra thiết bị | BI-07 đạt. Không gắn dữ liệu mock vào build thật |
| 07 · MM-05A | Câu hỏi xác định, hạn mức, fallback và liên kết đúng | BI-01–08 đạt ở phạm vi liên quan. Chưa mở lệnh ghi |
| 08 · MM-07/08 | Báo cáo tải pilot, chi phí, rủi ro và quyết định mở rộng | Chỉ mở phạm vi có bằng chứng và phương án quay lui |

Nếu cùng task đã tồn tại trong V2 thì cập nhật task gốc. Không tạo hai checklist thực thi độc lập.

## 11. Đo tiến độ, nghiệm thu và phát hành

### MM-00 — Hướng dẫn bắt đầu cho người triển khai

Đọc AGENTS.md, docs/index.md, docs/agent-context.md, Project Standards, capability đã chấp thuận và các change đang hoạt động. Dùng Superpowers theo quy trình hiện tại. Xác nhận SHA, tình trạng working tree và phạm vi. Bước đầu chỉ thu thập bằng chứng. Không đổi code, migration, dữ liệu hoặc flag.

- Lập bảng use case → actor → route, tool hoặc job → service → repository → RPC, bảng, Storage → owner → test → rủi ro. Ghi path và dòng cho cạnh quan trọng. Đánh dấu đường đi chưa phân giải được.
- Kiểm kê cả client gọi Supabase trực tiếp, SQL ngoài migrations, RLS, grant, trigger, cron, auto-import và cache. Tách source khai báo với trạng thái đã áp trên DB.
- Phân loại file và workflow cần giữ, bọc, refactor hoặc viết mới. Chọn một tập use case cố định cho từng đợt. Ghi riêng mẫu số thay đổi để không làm đẹp tỷ lệ chuyển đổi.
- Đề xuất bằng chứng trong docs/changes/modular-monolith-ai-foundation/ nếu chưa có bundle tương đương. Gồm index.md, proposal.md, architecture-design.md, baseline.md, implementation-plan.md và verification.md. Giữ docs làm nguồn chuẩn, không thêm frontmatter vào index thư mục con. Chạy knowledge:check khi cập nhật docs.

| Chỉ số | Mẫu số và cách tính |
|---|---|
| Chuyển đổi | Use case đã qua điểm vào mới và đạt DoD / toàn bộ use case trong đợt |
| Phụ thuộc | Cạnh hợp lệ / tổng cạnh đã phân giải. Báo riêng cạnh chưa phân giải và số chu trình |
| Ownership | Bảng có owner và đủ writer đã kiểm tra / tổng bảng nghiệp vụ |
| AI-ready | Use case mục tiêu có contract, policy, kết quả kiểm chứng và fallback / tổng use case AI mục tiêu |
| Tái sử dụng | Báo số lượng Keep, Wrap, Refactor, New theo loại thành phần. Không quy đổi số file thành tỷ lệ nghiệp vụ hoàn tất |

### Điều kiện bắt đầu và hoàn thành

Trước mỗi PR cần actor, kết quả mong đợi, capability, owner, phụ thuộc, test tái hiện, tác động PII và tiền, SLO, nguồn dữ liệu và rollback. Sau PR ghi SHA, môi trường, lệnh, kết quả, reviewer, liên kết evidence, chi phí và rủi ro còn lại. Dùng PASS, FAIL, BLOCKED, PENDING hoặc N/A có lý do cho từng mục.

| Mức theo Project Standards | Bằng chứng |
|---|---|
| V1 | Static review, knowledge, lint, typecheck và kiểm tra kiến trúc |
| V2 | Unit test cho công thức, mapping, fallback và điều kiện biên |
| V3 | Integration/service test, parity giữa API, UI và tool |
| V4 | Xác minh đúng DB đích, RPC, RLS và grants bằng quy trình an toàn |
| V5 | Lifecycle E2E, đối chiếu RG-01–25 và các BI liên quan |
| V6 | Security, retry, concurrency, timeout và lỗi có kiểm soát |
| V7 | Desktop, mobile, thiết bị thật, visual, focus, accessibility, offline khi áp dụng |
| V8 | Smoke sau triển khai và sign-off đúng revision |

**Quy tắc phát hành.** Trước phát hành, kiểm tra V1–V7 liên quan, không có P0 mở trong phạm vi, đủ bằng chứng tải và chi phí, có phê duyệt release riêng. Phát hành theo cờ độc lập cho Property, Dashboard, AI đọc, AI ghi và OCR. Thử nội bộ ở dữ liệu giả, sau đó nhóm owner được phép, theo dõi ít nhất một chu kỳ nghiệp vụ phù hợp trước mở rộng. V8 thực hiện sau triển khai được phép.

**Quay lui.** Khi sai quyền, sai tiền, gửi nhầm hoặc có phí ngoài chính sách, ngừng đường liên quan ngay. Nếu lỗi hiệu năng, dừng mở rộng và xác minh lại baseline. Tắt cờ, trở về bản đọc an toàn hoặc khóa thao tác nếu đường cũ cũng không an toàn. Giữ nguyên giao dịch đã commit và khóa idempotency, đối soát trước khi retry. Không rollback dữ liệu tiền bằng cách ghi đè bản backup. Chỉ xóa đường cũ sau khi hết thời gian theo dõi và không còn caller.

## 12. Sổ quyết định và điều kiện còn mở

| ID | Trạng thái |
|---|---|
| DEC-01 | Chốt hướng incremental, giữ stack và hệ thống V2 đang có |
| DEC-02 | Chốt free-first, chỉ cho phép xem xét phí Claude OCR. Không tự mua hay đổi gói |
| DEC-03 | Cập nhật quyết định cũ về thiếu backup. R-013 đã đóng. Vẫn coi DB là shared cho đến khi chứng minh tách biệt |
| DEC-04 | Giữ D-11 theo khoản cọc thực nhận, có trần và trừ khoản đã sử dụng |
| DEC-05 | Chốt pilot Property. Vị trí thư mục và module owner cụ thể xác nhận sau MM-00 |
| DEC-06 | Mốc tải, độ trễ, tỷ lệ câu hỏi nội bộ và quota ứng dụng là mục tiêu thử nghiệm |
| DEC-07 | Chủ sản phẩm xác minh hosting phù hợp trước vận hành thương mại |
| DEC-08 | Platform xác nhận có DB và runtime độc lập trước thử tải |
| DEC-09 | Ops xác minh plan, usage, cờ runtime, timeout, đơn giá, trần tháng và điều kiện xử lý CCCD |
| DEC-10 | Security và Finance cung cấp nghiệm thu R-019 và concurrency. Không suy từ CI xanh |
| DEC-11 | Chủ sản phẩm duyệt visual, mẫu số lấp đầy và cách diễn đạt nợ chuyển kỳ trước áp dụng UI |

**Điểm bắt đầu** là MM-00. Công việc tiếp theo có thể chạy song song là kiểm tra quyền và xây fixture hiệu năng. Chưa bắt đầu refactor diện rộng Billing/Finance.

## 13. Nguồn đối chiếu theo revision

Các liên kết trỏ tới revision `4e3c8c4a` trên GitHub: AGENTS.md, Project Standards, risk register, V2 verification,
chính sách cọc (`docs/capabilities/contract-payments.md`), recovery verification, `scripts/backup/compare-manifest.mjs`,
`scripts/backup/finalize-manifest.mjs`, `server/utils/db.ts`, `server/utils/scope.ts`,
`server/repositories/dashboard/index.ts`, `app/utils/routes/operational.ts`,
`app/pages/dashboard/buildings/[id]/index.vue`, `app/components/buildings/BuildingDetailHero.vue`,
`server/services/ai/tools.ts`, `server/services/ai/chat.ts`, `nuxt.config.ts`,
`server/services/billing/periods.ts`, `server/services/billing/payments.ts`, `server/plugins/api-performance.ts`.

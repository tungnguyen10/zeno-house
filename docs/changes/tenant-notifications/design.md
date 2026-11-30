---
type: Design
title: "Tenant notifications: inbox, invoice events and Web Push"
status: draft
tags: [tenant, portal, notifications, pwa, design]
---

# Thiết kế đề xuất: thông báo cho người thuê

Ngày lập: **30/11/2026**, múi giờ Việt Nam.
Baseline đã đọc và đối chiếu remote: `feat/tenant-portal-production-pwa`,
`c4341010597e86e1e3fd6960644117f7fb548778`.

**Người dùng đã chốt kế hoạch ngày 30/11/2026 và yêu cầu lưu trên branch hiện tại.** Phạm vi người
nhận hóa đơn gồm **cả người đứng tên và roommate hiện tại đủ quyền**. Change vẫn chưa triển khai;
việc chốt kế hoạch không phải bằng chứng capability đã chạy trên production.
Trước khi ghi kế hoạch, branch đã được cập nhật tới `373a289e81d905b8d18b70b44d440f915d99e7fc`,
giữ các cập nhật migration production và database types mới của dự án.
Người dùng cho biết đã xử lý việc Supabase trước đó; lần lập kế hoạch này không xác minh lại
schema production và không thực hiện migration, deploy hoặc gửi thông báo.

## 1. Mục tiêu và phạm vi

Người thuê biết có hóa đơn mới hoặc thông báo từ quản lý mà không cần thường xuyên mở portal.
Quản lý phát hành hóa đơn theo quy trình đang có; thông báo hóa đơn được tạo tự động.
Một hộp thông báo trong portal lưu nội dung để xem lại, kể cả khi thiết bị chưa cho phép push.

Ba chức năng của bản đầu:

| Chức năng | Hành vi đề xuất |
| --- | --- |
| Hóa đơn mới | Tạo thông báo sau giao dịch phát hành thành công; bấm để xem đúng hóa đơn |
| Thông báo từ quản lý | Soạn nội dung, chọn phạm vi trong một tòa nhà, xem số người nhận và gửi |
| Hộp thông báo | Danh sách, chưa đọc/đã đọc, xem nội dung, đánh dấu đã đọc; push là kênh nhắc tùy chọn |

Nhắc hạn tự động, lịch gửi định kỳ, tin nhắn hai chiều, tệp đính kèm, trình soạn HTML, thông báo
quảng cáo và kênh SMS/Zalo là các phạm vi sau. Hai loại sự kiện ban đầu là `invoice.issued`
và `announcement.published`. Không tự nối thêm các sự kiện vào dispatcher trước khi có quy tắc nhận.

## 2. Căn cứ từ source hiện tại

- [PWA](../../capabilities/pwa-installability.md) đã có một worker, install/update prompt và
  offline shell. [Worker hiện tại](../../../app/service-worker/sw.ts) chưa xử lý push hoặc
  notification click. Không đăng ký worker thứ hai khi bổ sung tính năng.
- [Email hóa đơn](../../capabilities/invoice-email-delivery.md) có outbox trong transaction,
  gửi bất đồng bộ, retry và audit. Tái sử dụng cách tổ chức này; các bảng, quyền nhận và trạng thái
  push là domain riêng. Việc email đang bật và gửi được trên production chưa được kiểm chứng.
- [Dispatcher email](../../../server/services/invoice-email/dispatcher.ts) và
  [migration Cron](../../../supabase/migrations/20260727103000_migrate_nitro_schedulers_to_supabase_cron.sql)
  là mẫu cho Cron gọi Nitro qua endpoint có secret. Batch email hiện tại là 20, không dùng nguyên
  giới hạn đó cho push nhiều thiết bị nếu chưa đo tải.
- [Portal](../../features/tenant-portal.md) đã có API tự phân quyền, dữ liệu private/no-store,
  guard khi đổi tài khoản và năm tab điều hướng.
- [Invoice scope](../../../server/services/tenant-portal/invoice-scope.ts) chọn contract hiện tại
  khi người thuê đang là roommate; các trường hợp còn lại dùng tenant ID. Đây không phải phép hợp
  của hai tập hóa đơn. Push không mở rộng quyền xem hiện hành.

## 3. Quy tắc nhận thông báo

### 3.1 Hóa đơn

**Đã chốt với người dùng ngày 30/11/2026: cả người đứng tên và roommate hiện tại đủ quyền đều
thấy thông báo hóa đơn trong portal.** Ai bật push trên thiết bị thì nhận thêm thông báo hệ thống.
Đây là một chính sách chung cho hai nhóm, không phải hai luồng gửi độc lập hoặc một cài đặt A/B
theo từng tòa. Quyết định này áp dụng cho inbox/Web Push; luồng email theo capability hiện tại.

| Nhóm người nhận | Mục thông báo hóa đơn trong inbox | Push hóa đơn |
| --- | --- | --- |
| Người đứng tên | Có, nếu tài khoản portal hợp lệ và có quyền đọc đúng hóa đơn | Gửi tới các thiết bị đã đồng ý nhận push của người đó |
| Roommate hiện tại | Có, nếu thuộc đúng hợp đồng của hóa đơn, đang cư trú, tài khoản portal hợp lệ và được invoice API cho phép đọc | Gửi tới các thiết bị đã đồng ý nhận push của từng roommate đủ điều kiện |

Snapshot tập người đủ điều kiện khi tạo sự kiện, loại trùng tenant và kiểm tra lại quan hệ/quyền
khi gửi hoặc mở. Với nhánh roommate, loại người thuộc phòng/hợp đồng khác, đã chuyển đi, chưa tới
ngày chuyển vào hoặc gia nhập sau sự kiện. Người đứng tên tiếp tục theo quyền đọc hóa đơn hiện
hành, kể cả đã kết thúc cư trú nếu resolver còn cho phép. Nhân số người và thiết bị trong bài đo tải.

Mỗi người có một recipient/inbox record và trạng thái đọc riêng cho cùng một sự kiện hóa đơn.
Người đứng tên đã đọc không đánh dấu đã đọc cho roommate và ngược lại. Nhiều thiết bị của cùng
một người chia sẻ read state, không tạo thêm mục inbox. Mọi người mở cùng hóa đơn đã được phân
quyền; việc gửi nhiều người không tạo thêm hóa đơn hoặc bản sao nghĩa vụ thanh toán.

Khi gửi và khi mở, dùng cùng quy tắc quyền với invoice detail. Không chỉ kiểm tra
`invoice.tenant_id`; không yêu cầu mọi người nhận phải có hợp đồng đang hoạt động vì một số
người thuê cũ vẫn có quyền đọc hóa đơn của chính họ. Trường hợp từng là người đứng tên rồi chuyển
sang roommate ở nơi khác phải theo đúng resolver hiện tại, không tự cộng thêm quyền lịch sử.

| Tình huống | Xử lý đề xuất |
| --- | --- |
| Tính nháp hoặc vừa mở tháng | Không tạo thông báo hóa đơn |
| Phát hành thành công | Lưu sự kiện và ý định gửi cùng transaction; dispatcher chỉ gửi sau commit |
| Transaction rollback | Không có thông báo hoặc ý định gửi tồn tại |
| Phát hành và thu tiền ngay | Thông báo trung tính, không yêu cầu thanh toán một khoản đã trả |
| Phát hành lại | Một sự kiện cho hóa đơn thay thế; khóa chống trùng theo ID mới, không theo tháng |
| Hóa đơn bị hủy trước khi gửi | Bỏ gửi push cũ; hộp thông báo phản ánh trạng thái hiện tại |
| Hóa đơn bị hủy sau khi đã gửi | Khi mở phải đọc trạng thái mới; không hứa thu hồi được thông báo hệ điều hành |
| Chưa có tài khoản portal hợp lệ | Ghi lý do không đủ điều kiện; không tự tạo tài khoản hoặc gửi sang người khác |
| Có portal, chưa bật push | Vẫn có mục trong hộp thông báo; không coi thiếu thiết bị là lỗi phát hành |
| Hóa đơn chốt trả phòng | Có tạo thông báo, theo cùng quy tắc người nhận như hóa đơn thường |
| Thu hồi tài khoản sau khi chốt | Tắt mọi subscription của tài khoản trong cùng thao tác revoke; job còn chờ bị bỏ qua khi recheck |

**Đã chốt ngày 30/11/2026:** hóa đơn chốt trả phòng
([contract checkout settlement](../../../supabase/migrations/20261001143337_contract_checkout_settlement.sql))
cũng tạo thông báo. Sau khi chốt xong, quản lý thu hồi tài khoản portal qua luồng
[revoke](../../../server/services/tenant-portal/accounts.ts) hiện có. Luồng này phải vô hiệu hóa
mọi push subscription của tài khoản, không chỉ dựa vào cascade khi xóa Auth vì soft-delete vẫn giữ
Auth row. Người thuê có thể không kịp xem thông báo trước khi bị thu hồi; đó là hành vi chấp nhận.
Recipient gắn với tenant, nên nếu tenant được cấp tài khoản mới sau này (thuê lại), các mục cũ chỉ
hiển thị khi resolver quyền hóa đơn hiện hành vẫn cho phép đọc nội dung liên kết.

### 3.1a Một nguồn quy tắc quyền hóa đơn

[resolveTenantInvoiceScope](../../../server/services/tenant-portal/invoice-scope.ts) đang viết bằng
TypeScript và phụ thuộc ngày hiện tại. Việc snapshot người nhận chạy trong SQL ở transaction
phát hành. Để tránh hai bản quy tắc trôi lệch nhau:

- Thêm một hàm SQL `tenant_can_read_invoice(tenant_id, invoice_id, as_of)` (và biến thể liệt kê
  người nhận theo invoice) làm nguồn duy nhất cho snapshot, recheck khi gửi và kiểm tra khi mở.
- Không đổi đường đọc hóa đơn hiện có trong change này; thêm **parity test** đối chiếu hàm SQL với
  resolver TypeScript trên cùng bộ fixture (primary, roommate, chuyển đi, chưa tới ngày vào,
  primary→roommate nơi khác). Lệch kết quả là lỗi chặn merge.
- Truy vấn trong trigger chỉ dùng lookup có index theo contract/tenant; đo thời gian trên đợt phát
  hành lớn nhất của một tòa (task 5.4) trước khi bật pilot.

Payload ngoài màn hình khóa dùng nội dung trung tính: **“Zeno House — Bạn có thông báo mới”**.
Tiêu đề tháng, số tiền, trạng thái thanh toán và nội dung quản lý được hiển thị trong portal sau
khi kiểm tra quyền. Không đặt CCCD, số tài khoản, signed URL, tên người thuê hoặc nội dung tự do
trong payload push. Cách này cũng giảm hậu quả khi một thông báo đã được gửi tới thiết bị dùng chung.

### 3.2 Thông báo của quản lý

Một lần gửi thuộc **một tòa nhà đang chọn**. Quản lý chọn toàn bộ cư dân hiện tại, một hoặc nhiều
phòng, hoặc người cụ thể trong tòa đó. Bao gồm người đứng tên và roommate đang cư trú theo
resolver hiện hành; loại người đã chuyển đi và người chưa tới ngày chuyển vào.

Quyền publish là capability riêng, cấp mặc định đề xuất cho admin/owner/manager trong đúng phạm vi.
Tài khoản tenant không có quyền gửi. Preview và publish đều kiểm tra quyền phía server.

Màn hình hiển thị số người đủ điều kiện nhận trong portal, số người có ít nhất một thiết bị push,
và số người chưa có tài khoản phù hợp. Người và thiết bị là hai đơn vị khác nhau. Không đưa
endpoint hoặc khóa thiết bị vào DTO dành cho quản lý.

Lưu nội dung, tập người nhận đã loại trùng, audit và ý định gửi trong một thao tác publish nguyên tử.
Nếu phạm vi thay đổi từ lúc preview, yêu cầu xem lại số người trước khi publish; không mở rộng
ngầm. Người mới vào tòa sau đó không tự nhận thông báo cũ. Kiểm tra lại quan hệ cư trú trước
khi gửi một job còn nằm trong hàng đợi; người đã chuyển đi không nhận đợt gửi mới này.

Thông báo đã phát hành giữ nguyên nội dung cho các người nhận đã ghi nhận; sửa thông tin bằng
một thông báo đính chính mới. Người nhận có thể xem lại thông báo chung đã gửi cho mình sau khi
chuyển đi, nếu tài khoản vẫn hợp lệ. Hóa đơn liên kết luôn theo quyền invoice hiện tại.

## 4. Luồng sử dụng và giao diện mobile

### Người thuê

Sau đăng nhập, hiển thị một thẻ nhỏ: **“Nhận thông báo hóa đơn và tin từ quản lý”**, với
**Bật thông báo** và **Để sau**. Chỉ gọi quyền của trình duyệt sau khi bấm bật. Không chồng
install prompt và notification prompt; không lặp lại mỗi lần chuyển trang.

Khi chưa cài PWA trên iPhone/iPad, dẫn tới hướng dẫn cài hiện có, sau đó người dùng mở app từ
Home Screen và bật thông báo. Khi quyền bị từ chối, giải thích cách mở lại trong cài đặt;
không cố gọi lại popup. Dùng feature detection; trạng thái không hỗ trợ vẫn có hộp thông báo.

Giữ năm tab. Chuông trên header mở `/portal/notifications`; huy hiệu chỉ số chưa đọc. Trang này
có tất cả/chưa đọc, tải thêm, trạng thái rỗng/lỗi/thử lại và thao tác đánh dấu đã đọc. Settings
thiết bị nằm trong Tài khoản, có bật/tắt cho thiết bị hiện tại.

Một thông báo có một read state cho người thuê trên tất cả thiết bị. Chỉ đánh dấu đọc khi mở
thành công trong portal hoặc khi người thuê chủ động đánh dấu; nhận push hoặc mở danh sách chưa
đồng nghĩa đã đọc từng nội dung. Badge trong portal lấy từ server, không cộng theo số push.

### Cập nhật chuông và badge khi đang mở portal

Phương án V1 là **gần thời gian thực qua API**, dùng ba đường cập nhật sau; chưa thêm Supabase
Realtime channel hoặc quyền đọc trực tiếp bảng từ browser. V1a chưa có push nên chỉ dùng polling
và focus/reconnect; đường worker được thêm ở V1b:

| Tín hiệu | Hành vi |
| --- | --- |
| Worker nhận push | Sau khi yêu cầu hiện thông báo hệ thống, gửi `postMessage` dạng invalidation; tab hiện tại refetch số chưa đọc và inbox nếu đang mở |
| Portal vẫn ở foreground | Một vòng polling mỗi 30 giây khi authenticated, visible và online; người chưa bật push vẫn được cập nhật |
| Vào portal/inbox, focus hoặc visibility trở lại, reconnect, mark-read thành công | Refetch ngay qua coordinator dùng chung, gộp các tín hiệu trùng |

Coordinator đặt tại portal shell, không tạo timer riêng cho header và trang inbox. Lần polling kế
tiếp bắt đầu sau khi request trước kết thúc; không request chồng nhau. Tạm dừng khi hidden/offline,
logout hoặc dispose, hủy kết quả cũ qua session generation A→B→A. Khi lỗi, giữ giá trị đang hiển
thị kèm khả năng thử lại và backoff; không đặt badge về 0. Mốc 30 giây là mục tiêu cho tab đang
hoạt động, không cam kết đồng hồ thực khi browser throttling hoặc thiết bị bị suspend.

Polling chỉ lấy summary nhỏ gồm count và revision/version thay đổi do server tính; refresh danh
sách đang mở khi cần. Revision phải phản ánh tập thông báo/read state hợp lệ, không chỉ dựa vào
count vì một thông báo mới và một thông báo vừa đọc có thể giữ nguyên count. Tab ẩn nhận worker
message chỉ đánh dấu cần làm mới và fetch khi quay lại. Revision là giá trị server tính đơn giản
(ví dụ mốc thay đổi mới nhất của recipient của người gọi), không thêm bảng hoặc trigger riêng.
Không dùng BroadcastChannel ở V1; các tab khác hội tụ qua polling/focus. Một vòng cho mỗi cửa sổ đang visible được chấp nhận
ở V1; không thêm cơ chế bầu tab điều phối. Đây là badge trong portal; badge trên icon hệ điều hành
không thuộc tiêu chí V1.

### Hiện thông báo khi portal đang foreground

Với traditional Web Push đang đề xuất, **worker luôn gọi `showNotification` cho push hợp lệ kể cả
khi một tab đang focus**. Không dùng việc chỉ `postMessage` để thay thế thông báo hệ thống.
`userVisibleOnly: true` và yêu cầu hiển thị được giữ trên mọi nền tảng hỗ trợ; WebKit có thể thu hồi
subscription khi worker xử lý push im lặng. Đây là yêu cầu về xử lý push, không phải bảo đảm hệ
điều hành luôn bật banner hoặc âm thanh khi Focus/DND đang có hiệu lực.

Dùng `event.waitUntil`; nhánh hiển thị thông báo và nhánh gửi invalidation cho các tab không được
chặn nhau khi lỗi. Không cần gọi API hoặc phân giải invoice trước khi hiển thị payload trung tính.
Payload lỗi định dạng vẫn thử hiển thị thông báo chung và mở inbox, không crash trước
`showNotification`. Dùng tag ổn định theo sự kiện, không tạo thêm toast trong app cho cùng push,
không đánh dấu đã đọc và không thay đổi quy tắc explicit PWA update.

Bấm push mở một route nội bộ với ID mờ; API phân giải đích sau auth và kiểm tra quyền. Giữ đích
nội bộ qua bước đăng nhập; không chấp nhận URL tùy ý. Nếu phiên hiện tại không đúng tài khoản,
không hiển thị nội dung hoặc tự đổi tài khoản. Không cưỡng bức điều hướng một tab đang có form
chưa lưu; route guard phải được tôn trọng hoặc mở một cửa sổ riêng an toàn.

### Quản lý

Từ tòa nhà đang làm việc: **Thông báo → Tạo thông báo → nhập tiêu đề/nội dung → chọn người nhận
→ xem trước và gửi**. Bộ chọn toàn tòa là mặc định, có số lượng rõ ràng. Form text đơn giản,
giữ bản nháp trong bộ nhớ, có guard khi rời trang. Sau gửi hiển thị tiến độ tổng hợp và lỗi có thể
xử lý, không buộc quản lý hiểu thuật ngữ hàng đợi hoặc trạng thái kỹ thuật.

Hóa đơn tự gửi sau khi bật tính năng cho tòa. Không bổ sung nút xác nhận gửi vào từng lần phát hành.

## 5. Kiến trúc tối thiểu

Giữ Nuxt/Nitro, Supabase Postgres/Cron và service worker hiện có. Backend gửi Web Push tiêu chuẩn
với VAPID; private key và secret dispatcher chỉ ở môi trường server. Tái sử dụng các lớp API →
service → repository, Zod validator và DTO/mapper của dự án.

Tên bảng dưới đây là đề xuất để triển khai, chưa tồn tại trong baseline:

| Bảng | Trách nhiệm |
| --- | --- |
| `tenant_notifications` | Sự kiện/nội dung bất biến, building, nguồn invoice hoặc announcement, người tạo, thời điểm, trạng thái chuẩn bị gửi |
| `tenant_notification_recipients` | Người thuê nhận, liên kết notification, thời điểm đọc; unique notification + tenant |
| `tenant_push_subscriptions` | Endpoint/khóa thiết bị, tài khoản và tenant được server xác định, binding version, `eligible_from` của lần bật hiện tại, bật/tắt/hết hạn |
| `tenant_push_deliveries` | Một recipient + subscription + binding version, lease, số lần thử, lần thử kế tiếp và kết quả |

Recipient là nguồn dữ liệu của hộp thông báo. Notification + recipient lưu ý định gửi bền vững;
dispatcher mở rộng thành các delivery theo thiết bị qua thao tác idempotent có checkpoint.
Không tạo một mục inbox mới cho mỗi thiết bị. RLS bật và browser role không đọc/ghi trực tiếp;
API dùng quyền nhỏ nhất theo quy ước hiện hành. Index phục vụ tenant + thời gian, chưa đọc,
jobs đến hạn và các khóa unique chống trùng.

DB transaction phát hành chỉ ghi ý định nhỏ, không gọi mạng hoặc thực hiện fan-out mọi thiết bị.
SQL/audit thất bại phải rollback nhất quán. Lỗi mạng/provider xảy ra sau commit không làm đảo ngược
hóa đơn, mất inbox hoặc chặn thao tác quản lý.

### Dispatcher

**Chốt phương án kỹ thuật trong bản kế hoạch: Supabase `pg_cron` mỗi 60 giây → `pg_net` → private
Nitro dispatcher**, với secret trong Vault. Không đặt lịch này trong Vercel Cron. Giới hạn Hobby
của Vercel Cron là một lần/ngày cho mỗi job; nó không biến HTTP endpoint của Nitro thành endpoint
chỉ gọi được một lần/ngày. Invocation/runtime/usage của Vercel Functions vẫn cần kiểm tra.
Edge Function là một lựa chọn nơi chạy handler, không tự thay thế scheduler; V1 giữ handler Nitro.

Cron kiểm tra có pending fan-out, delivery đến hạn hoặc lease hết hạn bằng truy vấn có index và
kiểm tra dispatch flag trước khi gọi HTTP. Không có việc thì không đánh thức Nitro: gọi mỗi phút
dù rỗng sẽ tạo 43.200 invocation trong 30 ngày. Inbox vẫn đọc trực tiếp qua API, không chờ Cron.

Claim theo lease, dùng `FOR UPDATE SKIP LOCKED`, có concurrency và ngân sách thời gian. Batch
phải đo trên hóa đơn × người đứng tên/roommate đủ quyền × thiết bị của tải pilot;
20 job/phút của email không phải mức mặc định phù hợp. Không tăng batch vượt ngân sách runtime
đã xác minh để đạt mục tiêu độ trễ bằng cách bỏ qua timeout hoặc tranh chấp lease.

Retry lỗi tạm thời theo backoff có jitter, tôn trọng Retry-After khi có, giới hạn số lần và thời hạn.
Endpoint hết hạn phải bị vô hiệu hóa; không retry vĩnh viễn. Lỗi cấu hình/xác thực provider cần
trạng thái vận hành rõ ràng và khả năng dừng gửi.

**Mục tiêu độ trễ V1: ít nhất 95% delivery hợp lệ của tải pilot được push service chấp nhận trong
120 giây**, ở điều kiện bình thường. Đây là khoảng trễ 1–2 phút được đề xuất cho hóa đơn/thông báo
vận hành, không phải yêu cầu vài giây. Thời điểm điện thoại thực sự hiển thị nằm ngoài chỉ số này.

Đo từ thời điểm ghi ý định vào outbox tới provider acceptance như một đại lượng bảo thủ. DB
`created_at`/`now()` có thể là thời điểm bắt đầu transaction, không phải timestamp COMMIT chính xác;
ghi rõ điều đó trong báo cáo, không gọi phép đo này là độ trễ commit chính xác. Cohort đã đủ 120
giây phải tính job còn pending/quá hạn/thất bại là miss, không chỉ lấy percentile của các job gửi
thành công. Ghi riêng các lượt bị loại vì mất quyền/hết subscription, oldest pending age, queue
depth và thời gian từng attempt. Đo tải khi test bình thường và đo retry/outage riêng.

Nếu sau này cần mục tiêu vài giây, đánh giá đánh thức dispatcher ngay sau commit hoặc lịch dưới
phút, vẫn giữ outbox và Cron phục hồi. Đây không phải tiêu chí cần thêm vào V1 để nghiệm thu.

### Chống trùng và báo cáo trung thực

Unique source-event, recipient và device delivery chống tạo lặp bản ghi khi nhấn lại hoặc retry.
Tag/Topic ổn định giúp giảm các alert lặp lại cho cùng một thông báo. Web Push không có cam kết
idempotency phía provider tương đương Resend: crash sau khi provider nhận nhưng trước khi DB lưu
kết quả có thể khiến gửi lại. Một mục inbox là invariant; không hứa push đúng một lần tuyệt đối.

Phân biệt số người có inbox, người có thiết bị bật push, số thiết bị đã được dịch vụ push chấp nhận,
lỗi/bỏ qua và số người đã mở. Không hiển thị “người thuê đã nhận/đọc” chỉ từ HTTP success của provider.

### Vòng đời tài khoản và thiết bị

Mỗi browser installation chỉ gắn với một tài khoản tại một thời điểm; một tài khoản có thể bật
nhiều thiết bị. Client không được tự khai chủ sở hữu. Đổi tài khoản, logout và vô hiệu hóa account
phải dừng binding cũ, unsubscribe/rebind khi phù hợp và chặn phản hồi bất đồng bộ A→B→A.
Binding version ngăn job cũ tiếp tục dùng một endpoint đã chuyển sang tài khoản khác.
Mỗi lần bật lại hoặc đổi account phải tạo phiên bản mới cùng `eligible_from` do server ghi.
Fan-out và retry chỉ dùng binding đã đủ điều kiện tại thời điểm sự kiện và vẫn còn hợp lệ khi gửi;
không dùng `created_at` ban đầu của subscription để quyết định gửi thông báo cũ.

Dispatcher tái kiểm tra active link, trạng thái tài khoản/role/onboarding và quyền nội dung. Khi
logout ngoại tuyến hoặc một request đã gửi ra provider, không thể bảo đảm thu hồi ngay alert;
payload trung tính và phân quyền khi mở là yêu cầu bắt buộc. Không coi im lặng bỏ qua push là cơ chế
duy nhất bảo vệ dữ liệu. Endpoint là dữ liệu nhạy cảm; che khỏi log, bảo vệ mutation chống CSRF,
kiểm tra HTTPS/đích push hợp lệ và ngăn dispatcher bị dùng để truy cập URL nội bộ tùy ý.

Luồng revoke tài khoản portal (dùng sau khi chốt trả phòng) và disable account phải vô hiệu hóa
subscription ngay trong service, không chờ dispatcher phát hiện. Worker xử lý
`pushsubscriptionchange`: gửi subscription mới lên API khi phiên còn hợp lệ, nếu không thì để
endpoint cũ hết hạn. Đổi khóa VAPID làm mọi subscription cũ mất hiệu lực; quy trình đổi khóa là
đánh dấu subscription cũ hết hạn và để client đăng ký lại ở lần mở portal kế tiếp, không cố gửi
bằng khóa mới tới endpoint cũ.

### Tối ưu tải và dữ liệu

Đọc summary gọn, phân trang inbox, cập nhật theo worker invalidation, foreground polling 30 giây
và focus/reconnect như mục 4. Một tab đang hoạt động phát sinh tối đa khoảng hai lần polling/phút,
ngoài các lần refresh do sự kiện; khi không có push vẫn hội tụ. Đo request/tenant-session trong
pilot để theo dõi chi phí. Không polling liên tục ở nền. Thông báo không làm reload portal hay
tự kích hoạt worker mới. Không cache nội dung riêng tư, không lưu inbox/endpoint vào localStorage
và không thêm hàng đợi
ghi dữ liệu tài chính khi offline. Retention mặc định đề xuất: inbox/sự kiện 12 tháng, delivery log
90 ngày; xóa theo batch bằng một job pg_cron hằng ngày chạy hoàn toàn trong SQL (không gọi Nitro),
giữ audit nghiệp vụ theo chính sách hiện có. Không xóa dữ liệu lịch sử đang có.

Change này không sửa lịch Cron email hiện tại (gọi Nitro mỗi phút kể cả khi rỗng); cải tiến đó
nếu cần là change riêng.

## 6. Rollout trên baseline Supabase production

Tạo migration bổ sung, tương thích app cũ; flag tạo thông báo và flag gửi push độc lập, mặc định tắt.
Gate tạo thông báo phải được kiểm tra ngay trong DB/RPC transaction, với allowlist theo tòa;
không chỉ kiểm tra biến môi trường ở Nitro trước một trigger SQL luôn chạy.
Không tự gửi lại toàn bộ hóa đơn lịch sử khi bật. User bật push sau đó
chỉ nhận các sự kiện mới; inbox đã có vẫn xem được. Xác định thiết bị đủ điều kiện tại thời điểm
sự kiện để không phát lại job cũ sang một subscription vừa đăng ký.

Thứ tự: schema/privileges → deploy app và worker với flag tắt → fixture/account thử được chỉ định
→ kiểm tra thật trên iPhone/Android → bật một tòa pilot → theo dõi → mở rộng.

Dự án chỉ có deployment production và môi trường phát triển local, **dùng chung một DB Supabase
production**; không có preview hay staging. Máy local không giữ VAPID private key hay dispatch secret,
và Cron chỉ trỏ tới origin production. Điều này chỉ ngăn local gửi trực tiếp: Cron production vẫn
gửi mọi job mà app local ghi vào DB chung.

**Chặn ghi từ local là change tiên quyết riêng** ([local-production-write-guard](../local-production-write-guard/index.md),
ước lượng 9–13 giờ, gồm tạo dữ liệu QA). Lý do tách: app local ghi hóa đơn thật vào DB production đã là rủi ro có sẵn
(email outbox cũng bị ảnh hưởng), và việc chặn đụng tới mọi luồng phát hành billing/AI, không thuộc
riêng thông báo. Change đó chặn server-side các mutation phát hành hóa đơn và publish thông báo cho
tòa/cư dân thật khi app không chạy ở production; ngoại lệ chỉ cho tòa/tài khoản thử; môi trường lấy
từ cấu hình server đáng tin cậy, không từ header hay cờ phía client.

Quan hệ với change này:

- Không chặn phát triển và kiểm thử V1a/V1b: flag tạo thông báo theo tòa mặc định tắt, và pilot đầu
  tiên chỉ bật cho **tòa thử không có cư dân thật**, nên local ghi vào tòa thật không tạo job thông báo.
- **Bắt buộc hoàn tất trước khi bật flag cho bất kỳ tòa có cư dân thật nào** (bước mở rộng 5.6).
  Chỉ thiếu VAPID key ở local không được coi là đã cách ly môi trường.
- Mọi fixture và thử gửi giới hạn vào dữ liệu/tài khoản thử.

Nút dừng gửi chỉ dừng push; inbox và billing vẫn hoạt động. Tắt tính năng khi cần rồi sửa source,
giữ migration bổ sung tương thích; không rollback bằng cách xóa bảng hoặc dữ liệu trên production.
Các job quá thời hạn bị bỏ qua khi bật lại để không gửi dồn thông báo cũ.

## 7. Nguồn kỹ thuật và kế hoạch

- [WebKit: Web Push cho iOS/iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/):
  Home Screen web app từ iOS/iPadOS 16.4, quyền qua thao tác trực tiếp; không cần Apple Developer membership.
- [MDN: PushManager.subscribe](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe):
  HTTPS, subscription, VAPID và user gesture.
- [WebKit: Meet Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/):
  phần traditional Web Push giải thích yêu cầu user-visible và việc thu hồi subscription nếu silent push.
- [Supabase Cron](https://supabase.com/docs/guides/cron) và
  [Cron quickstart](https://supabase.com/docs/guides/cron/quickstart): scheduler pg_cron và HTTP invocation.
- [Vercel Cron usage](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing): giới hạn lịch Hobby
  một lần/ngày và hạn mức Functions tách biệt; đã đối chiếu ngày 30/11/2026.
- [web-push: thư viện gửi Web Push](https://github.com/web-push-libs/web-push): adapter server tiềm năng;
  chọn/pin phiên bản phù hợp runtime trong lúc triển khai, không thêm dependency trong đợt lập kế hoạch.
- [RFC 8030](https://www.rfc-editor.org/rfc/rfc8030.html): TTL, delivery và Topic replacement;
  Topic không chứng minh người dùng đã đọc hoặc exactly-once.
- [Kế hoạch triển khai](./implementation-plan.md): một checklist duy nhất, ước lượng và tiêu chí nghiệm thu.

---
type: Implementation Plan
title: "Tenant notifications implementation plan"
status: draft
tags: [tenant, portal, notifications, pwa, implementation]
---

# Kế hoạch thông báo người thuê — bản đầu

Ngày: **30/11/2026**. Baseline: `feat/tenant-portal-production-pwa`,
`c4341010597e86e1e3fd6960644117f7fb548778`.

**Kế hoạch đã được người dùng chốt ngày 30/11/2026 để lưu trên branch hiện tại.**
**Chưa triển khai code, migration hoặc bật gửi thông báo.** Trước khi ghi kế hoạch, branch đã
được cập nhật tới `373a289e81d905b8d18b70b44d440f915d99e7fc`, giữ các cập nhật production mới.
Thiết kế chuẩn cho change này nằm ở [design.md](./design.md). Đây là checklist triển khai duy nhất.
Người dùng đã chốt ngày 30/11/2026: **người đứng tên và roommate hiện tại đủ quyền đều thấy
thông báo hóa đơn trong portal; thiết bị đã bật push nhận thêm thông báo hệ thống**.

## Làm rõ sau review ngày 30/11/2026

| Điểm | Phương án ghi trong kế hoạch | Trạng thái |
| --- | --- | --- |
| Độ trễ và scheduler | Supabase pg_cron mỗi 60 giây → pg_net → Nitro; ≥95% delivery hợp lệ accepted trong 120 giây tính bảo thủ từ outbox; không dùng Vercel Cron | Đã chốt trong kế hoạch; chưa đo hoặc triển khai |
| Chuông/badge | Worker invalidation + API polling 30 giây chỉ khi visible/online + focus/reconnect; một coordinator; chưa thêm Supabase Realtime | Đã chốt trong kế hoạch; chưa triển khai |
| Push khi app đang mở | Luôn gọi showNotification cho push hợp lệ, rồi invalidation; không thêm toast hoặc tự đánh dấu đọc | Đã chốt trong kế hoạch; chưa triển khai |
| Ai nhận hóa đơn | Người đứng tên + roommate hiện tại đủ quyền; mỗi người có inbox/read state riêng, push theo opt-in của từng thiết bị | **Người dùng đã xác nhận ngày 30/11/2026; chưa triển khai** |

## Kết quả cần đạt

1. Phát hành hóa đơn thành công tự tạo thông báo cho người đứng tên và roommate hiện tại đủ quyền đọc, có tài khoản portal phù hợp.
2. Quản lý gửi được thông báo trong tòa đang phụ trách, theo toàn tòa/phòng/người thuê.
3. Người thuê có hộp thông báo và tự chọn bật Web Push trên từng thiết bị.
4. Billing và inbox tiếp tục hoạt động khi dịch vụ push lỗi; thông báo tuân thủ quyền hiện tại.
5. Có bằng chứng SQL, CI và kiểm thử PWA trên thiết bị trước khi mở rộng production.

## Ước lượng

| Mục | Kết quả review được | Giờ công |
| --- | --- | ---: |
| 1. Dữ liệu, API và hộp thông báo | Phân quyền, read state, chuông, danh sách mobile | 10–14 |
| 2. Đăng ký thiết bị và Web Push | Bật/tắt, worker, gửi có retry, an toàn khi đổi tài khoản | 12–18 |
| 3. Tự động theo hóa đơn | Hook atomic, người đứng tên và roommate đủ quyền, đúng trạng thái, chống tạo trùng | 10–16 |
| 4. Gửi thông báo của quản lý | Form gọn, audience preview, publish có audit, lịch sử | 8–12 |
| 5. Kiểm thử tích hợp và rollout | SQL/CI, tải hàng đợi, iPhone/Android, pilot production | 12–16 |
| **Tổng** | **Bản đầu gồm cả nghiệm thu** | **52–76** |

Tương đương khoảng **7–10 ngày công**, với một kỹ sư tập trung 8 giờ/ngày, đã quen codebase.
Đây là ước lượng lập kế hoạch, không phải lời hứa ngày hoàn thành. Bao gồm kiểm thử theo từng
phần và một vòng sửa lỗi tích hợp thông thường. Thời gian chờ quyền truy cập, thiết bị, phản hồi
hoặc pipeline nằm ngoài giờ công. Điều chỉnh kiến trúc auth, thay nền tảng push, môi trường có
schema khác đáng kể hoặc thêm các loại thông báo làm thay đổi ước lượng.

Ước lượng đã bao gồm foreground polling/worker invalidation trong phần 1–2 và **4–6 giờ** bổ
sung trong phần 3 cho việc xác định/snapshot roommate, kiểm thử thay đổi quan hệ và tải nhiều
người nhận theo quyết định đã chốt. Đây là ước lượng trước triển khai, chưa phải thời gian đo thực.

Giả định: tiếp tục stack Nuxt/Supabase và một origin PWA; baseline production đã sẵn sàng như
người dùng báo, nhưng preflight vẫn kiểm tra trước migration mới; có một tòa/tài khoản thử;
có thiết bị iPhone và Android để kiểm thử. Đo quy mô gửi thật trong task 1 trước khi chọn batch.

## Trình tự và mốc giao

Bắt đầu chuẩn bị task 5.1 cùng task 1. Task 2 và 3 có thể đi song song sau khi chốt dữ liệu/API
nếu có nhiều người làm; task 4 dùng chung nền từ task 1. Một người làm theo thứ tự 1 → 2 → 3 → 4 → 5.

- **Mốc A — hóa đơn dùng được:** 1–3 hoàn thành ở nguồn, test riêng đạt; có demo hóa đơn → inbox → push → mở đúng hóa đơn trên tài khoản thử. Chưa gọi là production hoàn tất.
- **Mốc B — quản lý gửi được:** 4 hoàn thành, đủ luồng thông báo chủ động và báo cáo trung thực.
- **Mốc C — phát hành:** 5 đạt, ghi SHA/schema/origin/thiết bị và pilot; sau đó mở rộng theo tòa.

Mỗi mục là một nhóm commit có thể review; giữ change này tách biệt về nội dung với các sửa lỗi
portal trước đó. Khi bắt đầu triển khai, đối chiếu trạng thái merge của branch hiện tại để chọn
base đúng, không đưa lại những commit đã merge vào PR mới.

## 1. Dữ liệu, API và hộp thông báo — 10–14 giờ

- [ ] **1.1 Hoàn thiện các thông số triển khai:** dùng chính sách người nhận hóa đơn đã được người
  dùng chốt (người đứng tên + roommate hiện tại đủ quyền); thông báo chung tới cư dân hiện tại
  trong một tòa; read state riêng theo người;
  tài khoản không hợp lệ bị loại; retention inbox 12 tháng/delivery 90 ngày; số hóa đơn/người/
  thiết bị pilot; mục tiêu ≥95% accepted ≤120 giây và foreground refresh 30 giây.
- [ ] **1.2 Viết kiểm thử quyền trước:** own/cross-tenant read và mark-read, liên kết disabled,
  account/role/onboarding, người đã chuyển đi, primary→roommate, không đủ quyền invoice.
- [ ] **1.3 Migration bổ sung:** bốn bảng ở design, FK/index/unique/lease/checkpoint, RLS/grants,
  service-role RPC tối thiểu và gate tạo thông báo ngay trong DB/RPC, mặc định tắt theo tòa;
  transaction và timeout có giới hạn. Không sửa tay generated types.
- [ ] **1.4 API theo lớp:** list/count/detail, mark-read/mark-all của chính người gọi. Dùng DTO/Zod,
  server-resolved identity, private/no-store. Summary có count và revision phản ánh thay đổi ngay
  khi count giữ nguyên; summary/list cùng quy tắc quyền, phân trang có giới hạn.
- [ ] **1.5 Giao diện:** chuông header, `/portal/notifications`, detail, filter, tải thêm, empty/error/
  offline/retry, trạng thái đã đọc. Dùng tokens/primitives hiện hành; giữ năm tab; guard đúng session.
- [ ] **1.6 Cập nhật khi đang dùng:** coordinator duy nhất trong portal shell; polling summary mỗi
  30 giây chỉ authenticated/visible/online; focus/visibility/reconnect/mark-read refresh ngay;
  worker message invalidates. Gộp burst, không request chồng, backoff và giữ count khi lỗi. Dừng/
  abort khi hidden/offline/logout/dispose, chặn kết quả A→B→A; test count không đổi nhưng list đổi.
  BroadcastChannel invalidation khi hỗ trợ, fallback polling/focus; không thêm Supabase Realtime V1.

**Nghiệm thu:** người không bật push vẫn đọc được thông báo; hai thiết bị dùng chung read state;
foreground tab không cần reload/focus lại để thấy thay đổi; không đọc/đổi trạng thái được nội
dung của người khác. Test timer/focus/push đến cùng lúc chỉ tạo một đợt fetch, browser suspend
phục hồi khi trở lại, nhiều tab và thiết bị hội tụ. Màn hình 320/390 px, tablet và desktop
không tràn; dark/light, focus, label và tap target được kiểm tra theo UI polish workflow của repo.

**Vị trí dự kiến:** API `/api/tenant/notifications/**`, services/repositories notifications,
DTO/validators/mappers, portal header/pages/composables và migrations/verification.

## 2. Đăng ký thiết bị và Web Push — 12–18 giờ

- [ ] **2.1 Kiểm thử vòng đời:** subscribe/unsubscribe, nhiều thiết bị, endpoint trùng, binding
  version, A→B→A, account disable, denied/unsupported và logout khi request đang chờ.
- [ ] **2.2 API thiết bị:** upsert/delete theo user/tenant server xác định; một installation một
  account; ghi binding version và `eligible_from` mới khi bật lại/đổi account; validate endpoint/keys,
  CSRF, rate limit và hạn mức thiết bị hợp lý; không log secrets.
- [ ] **2.3 UI opt-in:** nút Bật thông báo/Để sau, setting thiết bị, hướng dẫn iOS dùng install sheet
  hiện có. Không popup tự động, không chồng prompts, không tiếp tục nhắc khi đã từ chối.
- [ ] **2.4 Worker:** nhận push, hiển thị payload trung tính, click qua route nội bộ có auth/scope,
  xử lý app đang mở/nền/đóng và form chưa lưu; giữ nguyên một registration và explicit update guard.
  Dùng event.waitUntil, luôn gọi showNotification cho push hợp lệ cả khi tab focus; invalidation
  qua postMessage không thay thế hiển thị. Payload parse lỗi có generic fallback. Test lỗi gửi
  message/client enumeration không ngăn showNotification; không toast trùng hoặc tự đánh dấu đọc.
- [ ] **2.5 Delivery adapter và queue:** VAPID server-only, expand delivery idempotent có checkpoint,
  claim/lease/time budget/concurrency, retry/backoff/expiry, dừng endpoint hỏng. Hạn chế bản ghi trùng
  bằng unique và notification tag; ghi rõ có thể lặp alert sau crash provider-accepted/DB-not-saved.
- [ ] **2.6 Cấu hình vận hành:** Cron private endpoint, secret riêng, flag dispatch, allowlist pilot,
  theo dõi oldest job/backlog/accepted/failed/expired. Fan-out và retry kiểm tra thời điểm binding
  có hiệu lực; kiểm thử bật lại và A→B→A không phát lại các push cũ. Scheduler Supabase mỗi 60 giây;
  SQL có index kiểm tra việc đến hạn/lease hết hạn trước khi gọi pg_net, queue rỗng không gọi Nitro.
  Xác minh Functions runtime/usage; không cấu hình lịch mỗi phút bằng Vercel Cron Hobby.

**Nghiệm thu:** push trên thiết bị thử mở đúng nội dung được phép; logout/đổi account không chuyển
binding cũ cho người mới. Provider lỗi không mất inbox. Không hiển thị dữ liệu riêng tư từ payload
hoặc cache. Không gắn trạng thái “đã đọc” vào việc provider chấp nhận request.

**Vị trí dự kiến:** `app/service-worker/sw.ts`, auth/session composables, settings account,
`/api/tenant/push-subscriptions/**`, `/api/internal/tenant-notifications/dispatch`, server adapter,
repository/RPC queue, runtime env và Cron/Vault configuration.

## 3. Tự động theo hóa đơn — 10–16 giờ

- [ ] **3.1 Kiểm thử các đường phát hành:** tính nháp, issue, issue-and-pay, reissue, void trước
  dispatch, rollback, gọi lặp và không có recipient/thiết bị.
- [ ] **3.2 Gắn sự kiện nguyên tử:** source hook bao phủ invoice insertion hợp lệ từ các RPC hiện
  có; loại draft/import không đủ điều kiện. Chỉ ghi ý định và recipient nhỏ trong transaction,
  không gọi mạng hoặc fan-out thiết bị trong billing transaction.
- [ ] **3.3 Lọc người nhận:** người đứng tên + roommate hiện tại đủ quyền, active account/link +
  live invoice scope; snapshot tập người nhận tại sự kiện và recheck khi gửi/mở. Loại trùng tenant.
  Riêng nhánh roommate: loại người thuộc phòng/hợp đồng khác, đã chuyển đi, chưa tới ngày chuyển
  vào hoặc gia nhập sau sự kiện. Người đứng tên đã kết thúc cư trú vẫn theo quyền đọc hóa đơn
  hiện hành nếu resolver cho phép. Không thay đổi quyền invoice/history;
  ghi skipped reason an toàn để hỗ trợ vận hành. Test người đứng tên và nhiều roommate đều có
  inbox, opt-in push độc lập; một người đọc không thay đổi read state của người khác, nhiều thiết
  bị của cùng người không tạo thêm mục inbox hoặc hóa đơn.
- [ ] **3.4 Nội dung và liên kết:** thông báo trung tính, dùng ID mới cho reissue, đọc trạng thái
  hiện tại khi mở; paid không bị yêu cầu trả tiền. Bật theo tòa chỉ tác động sự kiện mới.

**Nghiệm thu:** một lần issue thành công có một mục inbox riêng cho từng người đứng tên/roommate
đủ điều kiện, với read state riêng theo người. Rollback/draft
không tạo thông báo. Một hóa đơn mới được phát hành lại cùng tháng không bị dedupe mất. Không
đổi số dư, ngày hạn hoặc bất kỳ quy tắc tài chính nào để phục vụ việc gửi.

**Vị trí dự kiến:** billing issue/issue-and-pay repositories/RPC migrations, notification services,
shared invoice-scope resolver, billing/portal regression tests và SQL rollback fixtures.

## 4. Gửi thông báo của quản lý — 8–12 giờ

- [ ] **4.1 Kiểm thử scope và audience:** admin/owner/manager, sai tòa, phòng ngoài scope,
  primary+roommate trùng, chuyển đi/tới trong tương lai, account thiếu/disabled, audience thay đổi.
- [ ] **4.2 Preview người nhận:** derive server-side từ tòa/phòng/người, số người nhận trong portal,
  số người có push và số chưa có tài khoản; không trả dữ liệu thiết bị nhạy cảm.
- [ ] **4.3 Publish:** capability riêng, validate text, recheck snapshot/scope, idempotency key,
  content + recipients + audit + send intent cùng transaction. Click lặp không tạo hai đợt gửi.
- [ ] **4.4 UI:** form ngắn trong phạm vi tòa, preview thật, nút gửi có tổng số người, loading/error,
  guard bản nháp. Nội dung gửi rồi bất biến; đính chính là thông báo mới.
- [ ] **4.5 Lịch sử và kết quả:** đối chiếu inbox recipients, push-eligible people/devices,
  accepted/failed/skipped và opened/read; copy rõ ràng, không hứa phát thành công 100%.

**Nghiệm thu:** gửi đúng tập cư dân đã xem trước; chuyển tòa hoặc sửa ID trên client không vượt
quyền; người mới vào sau không được thêm vào đợt cũ. Người nhận không có push vẫn đọc được inbox.
Audit fail không để lại một đợt thông báo đã phát hành dở dang.

**Vị trí dự kiến:** dashboard notifications page/components, permissions, operator API/service,
audience repository/RPC, scoped audit và component/service/SQL tests.

## 5. Kiểm thử tích hợp và rollout — 12–16 giờ

- [ ] **5.1 Chuẩn bị sớm:** xác định origin HTTPS, quyền cloud/env, account/tòa thử, thiết bị iOS và
  Android, mức tải pilot. Baseline Supabase production được phép dùng; preflight không sửa dữ liệu
  thật và không phát thông báo tới cư dân trong lúc chuẩn bị fixture.
- [ ] **5.2 Kiểm tra candidate:** test hẹp cho từng phần, rồi typecheck, suite, lint, production
  build/PWA và knowledge check trên đúng SHA. Review quyền, billing atomicity và session races.
- [ ] **5.3 SQL và cấu hình:** apply migration bổ sung với flags off, grants/privileges/read-only
  catalog checks và rollback fixture tests; regenerate types từ schema thực. Xác minh Cron/Vault,
  secret endpoint, VAPID và origin; không suy diễn cloud success từ test SQL text. Preview dùng DB
  production chỉ được phát hành/publish vào tòa và tài khoản thử; chặn mutation khác tại server,
  bao gồm luồng AI/automation. Kiểm thử preview issue không enqueue cho cư dân thật: production
  Cron có thể đọc job chung dù preview không có khóa gửi.
- [ ] **5.4 Đo hàng đợi:** nhiều hóa đơn và nhiều thiết bị, hai dispatcher chạy cùng, lease timeout,
  provider lỗi/hết hạn/crash sau accept, backlog lớn. Chọn batch theo ngân sách runtime đã xác minh;
  đo ≥95% delivery hợp lệ accepted ≤120 giây ở tải pilot đã chốt và oldest job. Dùng outbox timestamp
  như proxy bảo thủ, không gọi created_at là thời điểm commit chính xác; pending/failed quá ngưỡng
  phải tính miss, không chỉ đo job thành công. Đo số lần HTTP lúc queue rỗng và API request mỗi
  tenant-session của polling, gồm người đứng tên + nhiều roommate và nhiều thiết bị; ghi outage/
  retry thành phép đo riêng.
- [ ] **5.5 Thiết bị thật:** iPhone Home Screen, Android Chrome/PWA, desktop đa tab; allow/deny,
  app foreground/background/closed, hết phiên, đổi account, offline/reconnect, nội dung bị hủy,
  safe area/keyboard/dark/light, hai phiên bản worker và form chưa lưu. Ghi phiên bản OS/browser.
  Foreground vẫn có lời gọi showNotification và badge refetch, không toast trùng; không cấp quyền
  push vẫn thấy inbox/badge đổi qua polling. Ghi riêng ảnh hưởng Focus/DND, không coi provider
  accepted là bằng chứng điện thoại đã hiển thị hoặc người thuê đã đọc.
- [ ] **5.6 Pilot và mở rộng:** bật một tòa/tài khoản thử, kiểm tra hóa đơn thực trong fixture và
  thông báo chủ động; theo dõi một đợt phát hành/sending có tải đại diện; xác nhận kill switch và
  stale-job expiry trước khi mở các tòa tiếp theo. Không gửi bù hóa đơn cũ.
- [ ] **5.7 Bằng chứng và tài liệu:** ghi SHA, migration, deployment, số liệu, thiết bị và lỗi còn
  mở; cập nhật capability/engineering docs khi đã được chấp nhận và xác minh. Đánh dấu production
  hoàn tất chỉ sau deploy và smoke thực, giữ nguyên lịch sử release pipeline hiện hành.

**Nghiệm thu:** đủ bằng chứng của một hành trình quản lý phát hành/gửi → đúng tenant inbox → push
thiết bị → mở đúng nội dung → read state, cùng ca phủ định về người/tòa khác và thay đổi account.
Khi dừng push, billing và inbox vẫn chạy; ứng dụng cũ tiếp tục tương thích với schema bổ sung.

## Những việc không cần người dùng cung cấp lúc duyệt kế hoạch

Không cần gửi password, private key hoặc tài khoản người thuê vào cuộc trò chuyện. Khi triển khai,
khóa VAPID có thể được tạo và đặt qua cấu hình server an toàn. Chỉ cần xác định tòa/tài khoản thử,
quyền cấu hình môi trường và người hỗ trợ kiểm thử iPhone/Android ở mốc nghiệm thu nếu chưa có sẵn.

## Trạng thái ở thời điểm lập kế hoạch

Tất cả task tính năng ở trên chưa bắt đầu. Người dùng đã chốt kế hoạch và yêu cầu ghi lên branch
ngày 30/11/2026, bao gồm quyết định người nhận. Đợt này chỉ cập nhật, xác minh và lưu bộ tài liệu.
Không có migration, deploy, đăng ký thiết bị hoặc gửi thông báo trong đợt này.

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
| Hóa đơn chốt trả phòng | Có tạo thông báo; sau khi chốt, revoke tài khoản portal và tắt mọi thiết bị push | **Người dùng đã xác nhận ngày 30/11/2026** |
| Quy tắc quyền | Một hàm SQL dùng cho snapshot/recheck/mở + parity test với resolver TypeScript hiện có | Chốt sau review |
| Chia bản giao | V1a inbox + hóa đơn (chưa push) → V1b Web Push → V1c thông báo quản lý | Chốt sau review |
| Chặn ghi từ local | Chỉ có production + local dùng chung DB production; change tiên quyết riêng chặn local phát hành/gửi tới tòa thật, bắt buộc trước khi bật cho tòa có cư dân thật | Chốt sau review |
| Đồng bộ giữa tab | Bỏ BroadcastChannel ở V1; polling/focus đủ để hội tụ | Chốt sau review |

## Kết quả cần đạt

1. Phát hành hóa đơn thành công tự tạo thông báo cho người đứng tên và roommate hiện tại đủ quyền đọc, có tài khoản portal phù hợp.
2. Quản lý gửi được thông báo trong tòa đang phụ trách, theo toàn tòa/phòng/người thuê.
3. Người thuê có hộp thông báo và tự chọn bật Web Push trên từng thiết bị.
4. Billing và inbox tiếp tục hoạt động khi dịch vụ push lỗi; thông báo tuân thủ quyền hiện tại.
5. Có bằng chứng SQL, CI và kiểm thử PWA trên thiết bị trước khi mở rộng production.

## Ước lượng

| Mục | Kết quả review được | Giờ công |
| --- | --- | ---: |
| 1. Dữ liệu, API và hộp thông báo | Phân quyền, read state, chuông, danh sách mobile, job retention | 12–16 |
| 2. Đăng ký thiết bị và Web Push | Bật/tắt, worker, gửi có retry, an toàn khi đổi/thu hồi tài khoản | 16–22 |
| 3. Tự động theo hóa đơn | Hàm quyền SQL + parity test, hook atomic, hóa đơn chốt trả phòng, chống tạo trùng | 12–18 |
| 4. Gửi thông báo của quản lý | Form gọn, audience preview, publish có audit, lịch sử | 8–12 |
| 5. Kiểm thử tích hợp và rollout | SQL/CI, tải hàng đợi, iPhone/Android, pilot production (chia theo bản) | 15–18 |
| **Tổng change này** | **V1a + V1b + V1c gồm cả nghiệm thu** | **63–86** |
| Change tiên quyết [`local-production-write-guard`](../local-production-write-guard/index.md) | Chặn app local phát hành/publish vào tòa thật trên DB production; dữ liệu QA | 9–13 (riêng) |

Tương đương khoảng **8–11 ngày công** cho change này, với một kỹ sư tập trung 8 giờ/ngày, đã quen
codebase. Đây là ước lượng lập kế hoạch, không phải lời hứa ngày hoàn thành. Bao gồm kiểm thử theo
từng phần và một vòng sửa lỗi tích hợp thông thường. Thời gian chờ quyền truy cập, thiết bị, phản
hồi hoặc pipeline nằm ngoài giờ công. Điều chỉnh kiến trúc auth, thay nền tảng push, môi trường có
schema khác đáng kể hoặc thêm các loại thông báo làm thay đổi ước lượng.

Giả định: tiếp tục stack Nuxt/Supabase và một origin PWA; baseline production đã sẵn sàng như
người dùng báo, nhưng preflight vẫn kiểm tra trước migration mới; có một tòa/tài khoản thử không có
cư dân thật; có thiết bị iPhone và Android để kiểm thử. Đo quy mô gửi thật trước khi chọn batch.

## Trình tự và bản giao

Ba bản giao tuần tự, mỗi bản là một PR review được và có nghiệm thu riêng:

| Bản | Gồm task | Giờ công | Giá trị và rủi ro |
| --- | --- | ---: | --- |
| **V1a — Inbox + hóa đơn** | 1 (trừ phần worker ở 1.6), 3, 5.1–5.3 phần liên quan | 30–40 | Người thuê thấy hóa đơn mới trong portal; không cần VAPID, Cron hay thiết bị thật |
| **V1b — Web Push** | 2, phần worker ở 1.6, 5.4–5.5 | 22–30 | Thêm kênh nhắc trên thiết bị; rủi ro vận hành nằm gọn trong bản này |
| **V1c — Thông báo quản lý** | 4, phần liên quan của 5.5 | 11–16 | Dùng lại inbox và push đã ổn định |

Sau V1a có thể bật tạo thông báo cho tòa thử. Pilot trên tòa có cư dân thật (5.6) chỉ sau khi
change `local-production-write-guard` đã deploy. Change chặn local có thể làm song song với V1a.

- **Mốc A — hóa đơn trong inbox (V1a):** tài khoản thử thấy hóa đơn mới, kể cả hóa đơn chốt trả
  phòng, đúng người, đúng read state. Chưa gọi là production hoàn tất.
- **Mốc B — push (V1b):** hóa đơn → inbox → push → mở đúng hóa đơn trên iPhone/Android thử.
- **Mốc C — quản lý gửi được (V1c):** luồng thông báo chủ động và báo cáo trung thực.
- **Mốc D — phát hành:** change chặn local đã deploy; 5.6 đạt, ghi SHA/schema/origin/thiết bị và
  pilot; sau đó mở rộng theo tòa.

Giữ change này tách biệt về nội dung với các sửa lỗi portal trước đó. Khi bắt đầu triển khai, đối
chiếu trạng thái merge của branch hiện tại để chọn base đúng, không đưa lại commit đã merge vào PR mới.

## 1. Dữ liệu, API và hộp thông báo — 12–16 giờ (V1a)

- [ ] **1.1 Hoàn thiện các thông số triển khai:** dùng chính sách người nhận hóa đơn đã được người
  dùng chốt (người đứng tên + roommate hiện tại đủ quyền); thông báo chung tới cư dân hiện tại
  trong một tòa; read state riêng theo người;
  tài khoản không hợp lệ bị loại; retention inbox 12 tháng/delivery 90 ngày; số hóa đơn/người/
  thiết bị pilot; mục tiêu ≥95% accepted ≤120 giây và foreground refresh 30 giây.
- [x] **1.2 Viết kiểm thử quyền trước** (V1a: `tests/server/tenant-notifications/{service,repository,api}.test.ts`)**:** own/cross-tenant read và mark-read, liên kết disabled,
  account/role/onboarding, người đã chuyển đi, primary→roommate, không đủ quyền invoice.
- [x] **1.3 Migration bổ sung** (V1a: phần inbox — `20261201090000_tenant_notifications_inbox.sql`; V1b: bảng thiết bị/delivery, checkpoint fan-out `push_fanout_state`, cờ gửi `push_enabled` theo tòa và retention delivery 90 ngày — `20261202090000_tenant_push_subscriptions.sql`)**:** bốn bảng ở design, FK/index/unique/lease/checkpoint, RLS/grants,
  service-role RPC tối thiểu và gate tạo thông báo ngay trong DB/RPC, mặc định tắt theo tòa;
  transaction và timeout có giới hạn. Job pg_cron retention hằng ngày chạy thuần SQL (inbox/sự kiện
  12 tháng, delivery 90 ngày, xóa theo batch). Bảng thiết bị/delivery có thể tạo ở V1b. Không sửa
  tay generated types.
- [x] **1.4 API theo lớp** (V1a: `/api/tenant/notifications`, `summary`, `[id]`, `[id]/read`, `read-all`; DTO tại `app/types/tenant-notifications.ts`)**:** list/count/detail, mark-read/mark-all của chính người gọi. Dùng DTO/Zod,
  server-resolved identity, private/no-store. Summary có count và revision phản ánh thay đổi ngay
  khi count giữ nguyên; summary/list cùng quy tắc quyền, phân trang có giới hạn.
- [x] **1.5 Giao diện** (V1a: `PortalNotificationBell` trong `PortalHeader`, `/portal/notifications`, `/portal/notifications/[id]`)**:** chuông header, `/portal/notifications`, detail, filter, tải thêm, empty/error/
  offline/retry, trạng thái đã đọc. Dùng tokens/primitives hiện hành; giữ năm tab; guard đúng session.
- [x] **1.6 Cập nhật khi đang dùng** (V1a: `providePortalNotifications` trong `layouts/tenant.vue`, `invalidate()` công khai; V1b: `listenPortalWorkerMessages` nối message `tenant-notifications:invalidate` của worker vào `invalidate()`, tab ẩn refetch khi quay lại)**:** coordinator duy nhất trong portal shell; polling summary mỗi
  30 giây chỉ authenticated/visible/online; focus/visibility/reconnect/mark-read refresh ngay;
  worker message invalidates (V1b). Gộp burst, không request chồng, backoff và giữ count khi lỗi. Dừng/
  abort khi hidden/offline/logout/dispose, chặn kết quả A→B→A; test count không đổi nhưng list đổi.
  Không dùng BroadcastChannel và không thêm Supabase Realtime ở V1; các tab hội tụ qua polling/focus.

**Nghiệm thu:** người không bật push vẫn đọc được thông báo; hai thiết bị dùng chung read state;
foreground tab không cần reload/focus lại để thấy thay đổi; không đọc/đổi trạng thái được nội
dung của người khác. Test timer/focus/push đến cùng lúc chỉ tạo một đợt fetch, browser suspend
phục hồi khi trở lại, nhiều tab và thiết bị hội tụ. Màn hình 320/390 px, tablet và desktop
không tràn; dark/light, focus, label và tap target được kiểm tra theo UI polish workflow của repo.

**Vị trí dự kiến:** API `/api/tenant/notifications/**`, services/repositories notifications,
DTO/validators/mappers, portal header/pages/composables và migrations/verification.

## 2. Đăng ký thiết bị và Web Push — 16–22 giờ (V1b)

- [x] **2.1 Kiểm thử vòng đời** (V1b server: `tests/server/tenant-notifications/push-{subscriptions,api,sql}.test.ts`, `tests/server/tenant-portal/accounts.test.ts`; denied/unsupported và logout khi request đang chờ phía client kiểm thử cùng 2.3/2.4)**:** subscribe/unsubscribe, nhiều thiết bị, endpoint trùng, binding
  version, A→B→A, account disable, revoke sau chốt trả phòng (hard và soft delete), denied/unsupported
  và logout khi request đang chờ.
- [x] **2.2 API thiết bị** (V1b: `PUT/DELETE/GET /api/tenant/push-subscriptions`, tối đa 10 thiết bị active mỗi tenant; client gọi `DELETE` trước khi đăng xuất; CSRF dựa vào PUT/DELETE JSON + cookie SameSite=Lax như các mutation `/api/tenant` khác; chưa có rate limiter dùng chung nên chưa giới hạn tần suất)**:** upsert/delete theo user/tenant server xác định; một installation một
  account; ghi binding version và `eligible_from` mới khi bật lại/đổi account; validate endpoint/keys,
  CSRF, rate limit và hạn mức thiết bị hợp lý; không log secrets. `TenantAccountService.revoke` và
  `setStatus(disabled)` vô hiệu hóa mọi subscription của tài khoản trong cùng thao tác.
- [x] **2.3 UI opt-in** (V1b: `PortalPushOptIn` trên trang chủ, `PortalPushDeviceSetting` trong Tài khoản, `usePortalPushSubscription`; logout gọi `releasePortalPushDevice` trước `signOut`; `NUXT_PUBLIC_VAPID_PUBLIC_KEY`)**:** nút Bật thông báo/Để sau, setting thiết bị, hướng dẫn iOS dùng install sheet
  hiện có. Không popup tự động, không chồng prompts, không tiếp tục nhắc khi đã từ chối.
- [x] **2.4 Worker** (V1b: `app/service-worker/tenant-notifications.ts`, dùng chung `app/utils/pwa/tenant-push.ts`; test `tests/pwa/tenant-push-worker.test.ts`)**:** nhận push, hiển thị payload trung tính, click qua route nội bộ có auth/scope,
  xử lý app đang mở/nền/đóng và form chưa lưu; giữ nguyên một registration và explicit update guard.
  Dùng event.waitUntil, luôn gọi showNotification cho push hợp lệ cả khi tab focus; invalidation
  qua postMessage không thay thế hiển thị. Payload parse lỗi có generic fallback. Test lỗi gửi
  message/client enumeration không ngăn showNotification; không toast trùng hoặc tự đánh dấu đọc.
  Xử lý `pushsubscriptionchange`: gửi subscription mới khi phiên hợp lệ, nếu không để endpoint cũ hết hạn.
- [x] **2.5 Delivery adapter và queue** (V1b: `server/services/tenant-notifications/{dispatcher,web-push,push-policy}.ts`, repository `server/repositories/tenant-notifications/push-deliveries.ts`, RPC trong `20261203090000_tenant_push_dispatch.sql`; `push_enabled_at` chặn gửi bù khi bật tòa; batch mặc định 50 cần chỉnh sau load test pilot)**:** VAPID server-only, expand delivery idempotent có checkpoint,
  claim/lease/time budget/concurrency, retry/backoff/expiry, dừng endpoint hỏng. Hạn chế bản ghi trùng
  bằng unique và notification tag; ghi rõ có thể lặp alert sau crash provider-accepted/DB-not-saved.
- [x] **2.6 Cấu hình vận hành** (V1b: `POST /api/internal/tenant-notifications/dispatch`, Cron `tenant-notifications-dispatch`, Vault `tenant_notifications_dispatch_secret`, env và runbook trong [verification.md](./verification.md); chưa áp dụng cloud)**:** Cron private endpoint, secret riêng, flag dispatch, allowlist pilot,
  theo dõi oldest job/backlog/accepted/failed/expired. Fan-out và retry kiểm tra thời điểm binding
  có hiệu lực; kiểm thử bật lại và A→B→A không phát lại các push cũ. Scheduler Supabase mỗi 60 giây;
  SQL có index kiểm tra việc đến hạn/lease hết hạn trước khi gọi pg_net, queue rỗng không gọi Nitro.
  Xác minh Functions runtime/usage; không cấu hình lịch mỗi phút bằng Vercel Cron Hobby. Ghi runbook
  đổi khóa VAPID: đánh dấu subscription cũ hết hạn, client đăng ký lại ở lần mở portal kế tiếp.

**Nghiệm thu:** push trên thiết bị thử mở đúng nội dung được phép; logout/đổi account không chuyển
binding cũ cho người mới. Provider lỗi không mất inbox. Không hiển thị dữ liệu riêng tư từ payload
hoặc cache. Không gắn trạng thái “đã đọc” vào việc provider chấp nhận request.

**Vị trí dự kiến:** `app/service-worker/sw.ts`, auth/session composables, settings account,
`/api/tenant/push-subscriptions/**`, `/api/internal/tenant-notifications/dispatch`, server adapter,
repository/RPC queue, runtime env và Cron/Vault configuration.

## 3. Tự động theo hóa đơn — 12–18 giờ (V1a)

- [ ] **3.1 Kiểm thử các đường phát hành** (V1a SQL: xong kiểm thử tĩnh trigger và kịch bản rollback trong `supabase/verification/tenant_notifications_inbox.sql`; chưa chạy trên cloud)**:** tính nháp, issue, issue-and-pay, hóa đơn AI, hóa đơn
  chốt trả phòng, reissue, void trước dispatch, rollback, gọi lặp và không có recipient/thiết bị.
- [x] **3.1a Hàm quyền SQL dùng chung:** `tenant_can_read_invoice(tenant, invoice, as_of)` và biến thể
  liệt kê người nhận theo invoice, dùng cho snapshot, recheck khi gửi và kiểm tra khi mở. Parity test
  với `resolveTenantInvoiceScope` trên cùng fixture (primary, roommate, chuyển đi, chưa tới ngày vào,
  primary→roommate nơi khác); lệch kết quả chặn merge. Không đổi đường đọc hóa đơn hiện có.
- [x] **3.2 Gắn sự kiện nguyên tử:** source hook bao phủ invoice insertion hợp lệ từ các RPC hiện
  có, gồm hóa đơn chốt trả phòng; loại draft/import không đủ điều kiện. Chỉ ghi ý định và recipient nhỏ trong transaction,
  không gọi mạng hoặc fan-out thiết bị trong billing transaction.
- [ ] **3.3 Lọc người nhận** (V1a SQL: xong snapshot người nhận và skip reason; recheck khi gửi/mở thuộc N2/V1b)**:** người đứng tên + roommate hiện tại đủ quyền, active account/link +
  live invoice scope; snapshot tập người nhận tại sự kiện và recheck khi gửi/mở. Loại trùng tenant.
  Riêng nhánh roommate: loại người thuộc phòng/hợp đồng khác, đã chuyển đi, chưa tới ngày chuyển
  vào hoặc gia nhập sau sự kiện. Người đứng tên đã kết thúc cư trú vẫn theo quyền đọc hóa đơn
  hiện hành nếu resolver cho phép. Không thay đổi quyền invoice/history;
  ghi skipped reason an toàn để hỗ trợ vận hành. Test người đứng tên và nhiều roommate đều có
  inbox, opt-in push độc lập; một người đọc không thay đổi read state của người khác, nhiều thiết
  bị của cùng người không tạo thêm mục inbox hoặc hóa đơn.
- [ ] **3.4 Nội dung và liên kết** (V1a SQL: xong khóa chống trùng theo ID hóa đơn mới và chỉ tác động sự kiện mới)**:** thông báo trung tính, dùng ID mới cho reissue, đọc trạng thái
  hiện tại khi mở; paid không bị yêu cầu trả tiền. Bật theo tòa chỉ tác động sự kiện mới.

**Nghiệm thu:** một lần issue thành công có một mục inbox riêng cho từng người đứng tên/roommate
đủ điều kiện, với read state riêng theo người. Rollback/draft
không tạo thông báo. Một hóa đơn mới được phát hành lại cùng tháng không bị dedupe mất. Không
đổi số dư, ngày hạn hoặc bất kỳ quy tắc tài chính nào để phục vụ việc gửi.

**Vị trí dự kiến:** billing issue/issue-and-pay repositories/RPC migrations, notification services,
shared invoice-scope resolver, billing/portal regression tests và SQL rollback fixtures.

## 4. Gửi thông báo của quản lý — 8–12 giờ (V1c)

- [x] **4.1 Kiểm thử scope và audience** (V1c: `tests/server/tenant-notifications/announcements-{service,repository,api,sql}.test.ts`, verification `supabase/verification/tenant_announcements.sql`; SQL chưa chạy trên cloud)**:** admin/owner/manager, sai tòa, phòng ngoài scope,
  primary+roommate trùng, chuyển đi/tới trong tương lai, account thiếu/disabled, audience thay đổi.
- [x] **4.2 Preview người nhận** (V1c: `POST /api/buildings/[id]/announcements/preview`, RPC `preview_tenant_announcement_audience`)**:** derive server-side từ tòa/phòng/người, số người nhận trong portal,
  số người có push và số chưa có tài khoản; không trả dữ liệu thiết bị nhạy cảm.
- [x] **4.3 Publish** (V1c: capability `tenant_announcements.publish`, write guard `announcement.publish`, RPC `publish_tenant_announcement` trong `20261204090000_tenant_announcements.sql`; `AUDIENCE_CHANGED` khi tập người nhận khác preview; push recheck `not_resident`)**:** capability riêng, validate text, recheck snapshot/scope, idempotency key,
  content + recipients + audit + send intent cùng transaction. Click lặp không tạo hai đợt gửi.
- [x] **4.4 UI** (V1c: `/dashboard/buildings/[id]/announcements/new`, liên kết từ trang tòa nhà; portal hiển thị tiêu đề/nội dung; QA giao diện trên trình duyệt còn chờ)**:** form ngắn trong phạm vi tòa, preview thật, nút gửi có tổng số người, loading/error,
  guard bản nháp. Nội dung gửi rồi bất biến; đính chính là thông báo mới.
- [x] **4.5 Lịch sử và kết quả** (V1c: `/dashboard/buildings/[id]/announcements` và `/[announcementId]`, RPC `tenant_announcement_stats`)**:** đối chiếu inbox recipients, push-eligible people/devices,
  accepted/failed/skipped và opened/read; copy rõ ràng, không hứa phát thành công 100%.

**Nghiệm thu:** gửi đúng tập cư dân đã xem trước; chuyển tòa hoặc sửa ID trên client không vượt
quyền; người mới vào sau không được thêm vào đợt cũ. Người nhận không có push vẫn đọc được inbox.
Audit fail không để lại một đợt thông báo đã phát hành dở dang.

**Vị trí dự kiến:** dashboard notifications page/components, permissions, operator API/service,
audience repository/RPC, scoped audit và component/service/SQL tests.

## 5. Kiểm thử tích hợp và rollout — 15–18 giờ (chia theo V1a/V1b/V1c)

- [ ] **5.1 Chuẩn bị sớm:** khi bắt đầu QA, tạo dữ liệu QA riêng (tòa, người đứng tên, roommate,
  tài khoản portal do người QA kiểm soát) hoặc dùng lại tòa QA của `local-production-write-guard`.
  Xác định origin HTTPS, quyền cloud/env, thiết bị iOS và
  Android, mức tải pilot. Baseline Supabase production được phép dùng; preflight không sửa dữ liệu
  thật và không phát thông báo tới cư dân trong lúc chuẩn bị fixture.
- [ ] **5.2 Kiểm tra candidate:** test hẹp cho từng phần, rồi typecheck, suite, lint, production
  build/PWA và knowledge check trên đúng SHA. Review quyền, billing atomicity và session races.
- [ ] **5.3 SQL và cấu hình:** apply migration bổ sung với flags off, grants/privileges/read-only
  catalog checks và rollback fixture tests; regenerate types từ schema thực. Xác minh Cron/Vault,
  secret endpoint, VAPID và origin; không suy diễn cloud success từ test SQL text. Đo thời gian
  trigger trên đợt phát hành lớn nhất của một tòa. Trước pilot trên tòa thật: xác nhận change
  `local-production-write-guard` đã deploy và có bằng chứng app local phát hành không enqueue cho
  cư dân thật.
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
- [ ] **5.6 Pilot và mở rộng:** bật trước cho tòa thử không có cư dân thật; tòa thật chỉ sau khi
  change chặn local đã deploy. Bật một tòa/tài khoản thử, kiểm tra hóa đơn thực trong fixture và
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
ngày 30/11/2026, bao gồm quyết định người nhận; cùng ngày cập nhật sau review (hóa đơn chốt trả
phòng, hàm quyền SQL dùng chung, chia V1a/V1b/V1c, tách change chặn local). Đợt này chỉ cập
nhật, xác minh và lưu bộ tài liệu.
Không có migration, deploy, đăng ký thiết bị hoặc gửi thông báo trong đợt này.

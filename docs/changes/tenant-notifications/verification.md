---
type: Verification Record
title: "Tenant notifications — Web Push dispatch runbook and verification"
status: draft
change_state: rollout-verification-pending
tags: [change, tenant, notifications, push, worker, verification]
---

# Tenant notifications — Web Push dispatch (V1b) runbook

Trạng thái: mã dispatcher, migration `20261203090000_tenant_push_dispatch.sql` và script
`supabase/verification/tenant_push_dispatch.sql` đã có kiểm thử tĩnh/đơn vị.

Trạng thái production Supabase (`alndujothmxhilmvykqs`):

- Đã áp dụng migration `20261201`–`20261204` và `20261207` (thu hồi `UPDATE`/`TRUNCATE`/`REFERENCES`/
  `TRIGGER` của `service_role` trên `tenant_announcements`, do default privileges của Supabase cấp dư).
  Cả 5 script `supabase/verification/tenant_*.sql` đã chạy pass (mỗi script rollback).
- Vault đã có `tenant_notifications_dispatch_secret`; `building_tenant_notification_settings` đã bật
  `invoice_notifications_enabled` và `push_enabled` cho hai tòa có tài khoản portal (Đào Duy Anh, Phan
  Tây Hồ). Hai tòa QA không có người thuê portal nên để tắt.

**Còn lại cho operator:** đặt env Vercel Production (bước 4), đảm bảo function max duration ≥ 35s,
deploy code lên `main`, bật `NUXT_TENANT_PUSH_DISPATCH_ENABLED=true` rồi thử trên thiết bị thật.
Cho tới khi bật kill switch, cron tick vẫn chỉ ghi warning/bỏ qua phía Nitro.

## Thứ tự triển khai bắt buộc

Code mới ghi vào `tenant_push_subscriptions` khi thu hồi/vô hiệu hóa tài khoản và đọc bảng thông báo
quản lý trong inbox, nên **migration phải chạy trước khi deploy code**:

1. Apply migration theo thứ tự `20261201090000` → `20261202090000` → `20261203090000` →
   `20261204090000`, rồi chạy `supabase/verification/*.sql` (kể cả parity hóa đơn). Khi chưa có dòng
   settings, mọi gate đều tắt.
2. Regenerate `app/types/database.types.ts` từ schema thật.
3. Tạo Vault secret `tenant_notifications_dispatch_secret`.
4. Đặt env Vercel Production: `NUXT_DEPLOYMENT_ENV=production` (bắt buộc — nếu thiếu, production bị
   chặn phát hành hóa đơn), `NUXT_TENANT_NOTIFICATIONS_DISPATCH_SECRET`, `NUXT_PUBLIC_VAPID_PUBLIC_KEY`,
   `NUXT_VAPID_PRIVATE_KEY`, `NUXT_VAPID_SUBJECT`; để `NUXT_TENANT_PUSH_DISPATCH_ENABLED` tắt.
5. Deploy code (sau bước 1 và 4).
6. Pilot: bật `invoice_notifications_enabled` cho tòa QA, kiểm tra inbox; rồi `push_enabled=true`, bật
   kill switch, redeploy và thử trên thiết bị thật.

Rollback: tắt cờ theo tòa và kill switch; không xóa bảng.

## Thành phần

- Supabase Cron `tenant-notifications-dispatch` (mỗi phút) gọi `public.tenant_push_dispatch_tick()`:
  hết hạn việc cũ bằng SQL, chỉ gọi `net.http_post` tới
  `POST /api/internal/tenant-notifications/dispatch` khi truy vấn có index tìm thấy fan-out đang chờ
  (tòa đã bật push) hoặc delivery đến hạn/lease hết hạn. Queue rỗng không gọi Nitro.
- Nitro dispatcher: fan-out → claim (lease 120 giây, batch mặc định 50) → kiểm tra lại ngay trước
  khi gửi → gửi Web Push (payload chỉ `{notificationId}`, TTL 86400, urgency `normal`, topic là
  hash ngắn của notification id) → ghi kết quả. Ngân sách ~20 giây mỗi lần gọi, tối đa 4 request
  song song. Batch size cần chỉnh sau load test pilot.
- **Vercel Functions:** max duration của function phải **≥ ~35 giây** (ngân sách 20 giây + timeout
  gửi 10 giây + ghi kết quả). Thấp hơn, function có thể bị cắt giữa chừng; job sẽ được nhận lại
  khi lease 120 giây hết hạn nhưng có thể lặp alert.

## Tạo khóa VAPID (operator)

```bash
npx web-push generate-vapid-keys
```

Lưu public key và private key vào trình quản lý secret; không commit, không dán vào issue/log.

## Biến môi trường (Vercel, server)

| Env | Ý nghĩa |
| --- | --- |
| `NUXT_PUBLIC_VAPID_PUBLIC_KEY` | Public key (client đăng ký thiết bị, server ký VAPID). |
| `NUXT_VAPID_PRIVATE_KEY` | Private key, chỉ server. |
| `NUXT_VAPID_SUBJECT` | `mailto:` liên hệ vận hành gửi cho push service. |
| `NUXT_TENANT_NOTIFICATIONS_DISPATCH_SECRET` | Secret riêng của endpoint dispatch (≥ 32 ký tự ngẫu nhiên). |
| `NUXT_TENANT_PUSH_DISPATCH_ENABLED` | Kill switch toàn cục, chỉ `true` mới gửi; mặc định tắt. |
| `NUXT_TENANT_PUSH_DISPATCH_BATCH_SIZE` | Tùy chọn, mặc định 50, tối đa 500. |

Thiếu secret → endpoint trả 404; sai secret → 401. Kill switch tắt hoặc thiếu/sai VAPID → 200 no-op
(không fan-out, không claim).

## Vault (Supabase)

Theo quy ước của `20260727103000_migrate_nitro_schedulers_to_supabase_cron.sql`; migration không
tạo giá trị secret.

- `nitro_scheduler_base_url` — đã có (dùng chung với các scheduler khác).
- `tenant_notifications_dispatch_secret` — **mới**, cùng giá trị với
  `NUXT_TENANT_NOTIFICATIONS_DISPATCH_SECRET`.

```sql
select vault.create_secret('<secret>', 'tenant_notifications_dispatch_secret');
```

Thiếu một trong hai secret, tick ghi `TENANT_PUSH_DISPATCH_VAULT_SECRETS_MISSING` (warning) và
không gọi HTTP.

## Bật theo tòa (allowlist pilot) và kill switch

- Bật: `update public.building_tenant_notification_settings set push_enabled = true where building_id = '<id>';`
  Trigger đóng dấu `push_enabled_at` bằng giờ DB. Chỉ sự kiện tạo từ thời điểm đó trở đi được
  fan-out; sự kiện cũ hơn đang chờ bị `skipped` (không gửi bù).
- Tắt theo tòa: `push_enabled = false` xóa `push_enabled_at`; lần bật lại bắt đầu cửa sổ mới.
  Sự kiện đang chờ của tòa tắt push bị `skipped` sau 24 giờ; delivery đã xếp hàng bị `skipped`
  (`building_push_disabled`) khi tới lượt gửi.
- Kill switch toàn cục: `NUXT_TENANT_PUSH_DISPATCH_ENABLED=false` rồi redeploy. **Trong thời gian
  tắt, nếu còn tòa `push_enabled = true` có việc đang chờ, cron vẫn gọi endpoint mỗi phút (endpoint
  trả 200 no-op)**; số lần gọi bị chặn bởi hạn 24 giờ vì SQL chuyển sự kiện/delivery quá 24 giờ sang
  `skipped`/`failed`. Muốn dừng hẳn (không còn lần gọi nào), tắt thêm `push_enabled` của các tòa.
  Không có gửi bù khi bật lại sau hơn 24 giờ.
- Rollback khẩn: tắt kill switch và/hoặc `push_enabled`; có thể
  `select cron.unschedule('tenant-notifications-dispatch');`. Không xóa bảng/dữ liệu.

## Kết quả và retry

- 201/202 → `accepted`, cập nhật `last_success_at` của subscription.
- 404/410 → delivery `expired`, subscription `expired` (`provider_gone`).
- 429/5xx/lỗi mạng → retry backoff mũ có jitter (tôn trọng `Retry-After`), tối đa 5 lần và 24 giờ
  tuổi, sau đó `failed` (`max_attempts`/`max_age`).
- 400/401/403/413 → `failed` với mã `http_<status>`; 401/403 ghi log vận hành
  `provider_auth_rejected` (thường do cấu hình VAPID sai).
- Endpoint ngoài allowlist host của N4 → `failed` (`endpoint_not_allowed`), không gọi mạng.
- Tuổi tính theo **cả thời điểm sự kiện**: sự kiện quá 24 giờ không bao giờ được gửi, kể cả khi
  fan-out trễ (ví dụ bật lại kill switch) — delivery `skipped` với `event_too_old` (claim bỏ qua,
  recheck và SQL dọn dẹp đều kiểm tra); retry không được hẹn quá 24 giờ sau sự kiện (`failed`,
  `max_age`).
- Ghi kết quả có kiểm tra lease: nếu lease đã hết hạn và bị lần chạy khác nhận lại, kết quả không
  được ghi, không cập nhật `last_success_at`, và được đếm là `leaseLost`.
- Kiểm tra lại trước khi gửi → `skipped` với mã: `event_too_old`, `subscription_inactive`, `binding_changed`,
  `recipient_hidden`, `already_read`, `building_push_disabled`, `account_inactive`,
  `invoice_unavailable`, `not_authorized`, `delivery_missing`.
- Có thể lặp alert nếu provider đã nhận nhưng DB chưa kịp ghi (crash giữa chừng); topic và tag
  thông báo của worker gộp alert trùng trên thiết bị.
- Log không bao giờ chứa endpoint, keys, VAPID private key hay body lỗi của provider.

## Theo dõi (SQL editor)

```sql
-- Backlog và job cũ nhất đang chờ
select status, count(*), min(created_at) as oldest
  from public.tenant_push_deliveries
 where created_at > now() - interval '24 hours'
 group by status;

-- Lỗi theo mã trong 24 giờ
select last_error_code, count(*)
  from public.tenant_push_deliveries
 where created_at > now() - interval '24 hours' and status in ('failed', 'expired', 'skipped')
 group by last_error_code order by 2 desc;

-- Fan-out đang chờ
select count(*), min(created_at) from public.tenant_notifications where push_fanout_state = 'pending';

-- Lần chạy cron gần nhất
select d.status, d.return_message, d.start_time
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
 where j.jobname = 'tenant-notifications-dispatch'
 order by d.start_time desc limit 10;
```

## Đổi khóa VAPID

1. Tạo cặp khóa mới (`npx web-push generate-vapid-keys`).
2. Tắt kill switch (`NUXT_TENANT_PUSH_DISPATCH_ENABLED=false`).
3. Đánh dấu mọi subscription hiện tại hết hạn (subscription gắn với public key cũ không dùng được với
   khóa mới):

   ```sql
   update public.tenant_push_subscriptions
      set status = 'expired', disabled_reason = 'vapid_rotated'
    where status = 'active';
   ```

4. Cập nhật `NUXT_PUBLIC_VAPID_PUBLIC_KEY` và `NUXT_VAPID_PRIVATE_KEY`, redeploy, bật lại kill switch.
5. Client đăng ký lại ở lần mở portal kế tiếp (thiết bị đã cho phép sẽ tạo subscription mới, rebind
   với `eligible_from` mới nên không nhận lại sự kiện cũ).

## Kiểm chứng sau khi áp dụng migration (chưa chạy)

- [ ] Chạy `supabase/verification/tenant_push_dispatch.sql` trên cloud (rollback cuối script).
- [ ] Xác nhận cron không tạo HTTP request khi queue rỗng (`cron.job_run_details`, `net._http_response`).
- [ ] Vercel Functions runtime Node chạy được `web-push`; max duration ≥ ~35 giây; đo thời gian mỗi lần dispatch.
- [ ] Load test pilot để chỉnh `NUXT_TENANT_PUSH_DISPATCH_BATCH_SIZE`.
- [ ] Push trên thiết bị thử mở đúng nội dung được phép; A→B→A không nhận lại push cũ.
- [ ] Chạy `supabase/verification/tenant_announcements.sql` sau khi áp dụng
  `20261204090000_tenant_announcements.sql` (rollback cuối script; cần ít nhất một `auth.users` làm actor).
- [ ] Môi trường không phải production chỉ gửi thông báo của quản lý cho tòa có trong
  `NUXT_NONPROD_WRITE_BUILDING_IDS` (guard `announcement.publish`).
- [ ] QA giao diện tạo/lịch sử/kết quả thông báo ở 375 px và desktop, cả light/dark; portal hiển thị
  tiêu đề và nội dung, không có liên kết hóa đơn.

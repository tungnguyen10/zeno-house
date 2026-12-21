---
type: Verification Record
title: "Modular Monolith AI foundation — capacity report template (numbers BLOCKED)"
status: draft
tags: [architecture, performance, capacity, verification, blocked]
---

# Báo cáo năng lực — mẫu, chưa có số đo

Mẫu theo [design §13.8](./design.md#138-pr-08--mm-0708-công-cụ-tải-có-chặn-mô-hình-chi-phí-và-mẫu-quyết-định-rollout)
và [brief §8.3 "Báo cáo cuối"](./brief.md). **Không có lần chạy tải nào đã được thực hiện.** Chưa có DB và runtime tách
biệt (DEC-08), nên mọi ô số bên dưới là `BLOCKED (DEC-08)`. Số lượng dùng/giá của Supabase, Vercel, OpenRouter là
`PENDING (DEC-09)`. Không có số nào trong file này là số đo production.

Nhãn nguồn: `BLOCKED (DEC-08)` · `PENDING (DEC-09)` · `assumption` · `source` · `measured-mock`.

## Kết luận hiện tại

| Mục | Giá trị |
|---|---|
| Mức tải bền vững công bố | `BLOCKED (DEC-08)` |
| Mức tải cao nhất đạt lặp lại (≥ 3 lần, có dư địa tài nguyên) | `BLOCKED (DEC-08)` |
| Điểm bão hòa (stress) | `BLOCKED (DEC-08)`, chỉ thăm dò |
| Forecast tháng | Chỉ là dự toán từ giả định (xem "Dự toán tháng") |

**Chưa có mức bảo đảm 30 hay 50 người đồng thời; stress 100 VU chỉ thăm dò.** Không suy ra năng lực gói cloud từ máy
phát triển; nếu chỉ có môi trường local thì công bố kết quả local và ghi rõ.

## Môi trường chạy

Mọi dòng điền khi có môi trường tách biệt.

| Mục | Giá trị |
|---|---|
| Fixture (S / M / L, brief §8.3) | `BLOCKED (DEC-08)` |
| Seed | `BLOCKED (DEC-08)` |
| SHA (`--sha`) | `BLOCKED (DEC-08)` |
| Runtime và phiên bản Node | `BLOCKED (DEC-08)` |
| Vùng (app và DB) | `BLOCKED (DEC-08)` |
| Gói compute (DB, app) | `BLOCKED (DEC-08)` |
| Cấu hình pool kết nối | `BLOCKED (DEC-08)` |
| Cấu hình cache (Dashboard 20 giây mỗi instance, báo cáo 15/300 giây) | `BLOCKED (DEC-08)` cho số đo; giá trị cấu hình lấy từ [verification PR 02](./verification.md#giới-hạn-trễ-cache-giữa-instance-task-19) |
| Tải nền trong lúc chạy | `BLOCKED (DEC-08)` |
| CPU và RAM máy chạy runner (một tiến trình Node; ở 100 VU có thể tự là nút cổ chai) | `BLOCKED (DEC-08)` |
| DB đích khác production (`PERF_LOAD_DB_REF` ≠ `PERF_PRODUCTION_DB_REF`) | `BLOCKED (DEC-08)` |

## Kịch bản × lần chạy

Mỗi kịch bản expected và peak chạy ít nhất 3 lần; ghi sample count, cold start, dải dao động và lần thất bại.
Tài khoản = số vai trò có cookie; VU = người dùng ảo; "request đồng thời tối đa" = số request đang xử lý lớn nhất;
RPS = request hoàn thành mỗi giây. Ba số này được tách, không gộp. Tổng hợp theo template route, không theo path.

| Kịch bản (VU × thời lượng) | Lần | Tài khoản | VU tối đa | Request đồng thời tối đa | RPS hoàn thành | p50 / p95 / p99 theo nhóm | Lỗi % | 429 | Timeout | Lý do dừng | Phục hồi |
|---|---:|---|---|---|---|---|---|---|---|---|---|
| Smoke (5 × 5 phút) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Normal (15 × 15 phút) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Expected (30 × 30 phút) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Expected | 2 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Expected | 3 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Peak (50 × 15 phút) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Peak | 2 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Peak | 3 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Burst (10 → 50 trong 5 phút) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Soak (20 × 2 giờ) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Stress (50 → 100, tối đa 10 phút; chỉ thăm dò) | 1 | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Cuối tháng (phát hành hàng loạt, push, Portal cùng lúc) | — | không chạy được: `runnable: false`, cần ghi và push | — | — | — | — | — | — | — | `BLOCKED (DEC-08)` | — |

## So với SLO (brief §8.1)

Cột SLO là mục tiêu đề xuất của brief (DEC-06: mục tiêu thử nghiệm, chưa phải cam kết). Cột đo được: `BLOCKED (DEC-08)`.

| Nhóm | SLO tại tải dự kiến và cao điểm | Expected (3 lần) | Peak (3 lần) | Kết luận |
|---|---|---|---|---|
| Read API thường, tìm tenant | P95 warm ≤ 500 ms | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Tìm hợp đồng | P95 warm ≤ 700 ms | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| Lệnh ghi chuẩn | P95 ≤ 1.000 ms đến khi commit | không đo: runner chỉ GET | không đo | `BLOCKED (DEC-08)` |
| Dashboard và Billing workspace | P95 warm ≤ 1.500 ms từng luồng | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| AI nội bộ | P95 ≤ 1.000 ms | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| AI có model | Token đầu ≤ 5 giây; câu đơn giản ≤ 15 giây | không đo: runner không gọi `POST /api/ai/chat` | không đo | `BLOCKED (DEC-08)` |
| Lỗi ngoài dự kiến (gồm 429 và timeout người dùng thấy) | < 0,5% tại normal, expected, peak | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |
| UI (LCP, INP, CLS tại p75) | LCP ≤ 2,5 giây, INP ≤ 200 ms, CLS ≤ 0,1; gắn nhãn lab hay field | không thuộc runner | không thuộc runner | `BLOCKED (DEC-08)` |
| Hồi quy | P95 tăng trên 10% so với mốc tương đương thì điều tra | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` | `BLOCKED (DEC-08)` |

## Dự toán tháng

### Dự toán từ giả định — không phải số đo

Đây là output của `npm run perf:cost -- --assumptions scripts/perf/cost-assumptions.json --fixture M --format md`
(Task 47), chép nguyên. Mọi số là **ước tính từ giả định**, không phải số đo và không phải usage thật:

- Egress uncached 62,4 GB/tháng (1248% của hạn mức uncached 5 GB, trạng thái `shed`) dựa trên giả định placeholder
  **20.000 request/ngày** và byte snapshot `measured-mock`. Con số này nói lên mô hình cần dữ liệu thật, không nói
  rằng hệ thống sẽ vượt hạn mức.
- Egress cached **không được mô hình hóa**: `UNVERIFIED`, cần usage thật của Supabase (PENDING DEC-09). Cached và
  uncached tính riêng, không cộng thành một quỹ.
- Lần gọi provider thất bại cũng tính vào hạn mức free (brief §9); mô hình chưa có hệ số retry hay thất bại, nên số lần
  gọi AI là cận dưới khi provider lỗi.
- Mô hình từ chối giả định có tỷ lệ thao tác (`traffic.operationMix`) không cộng đủ 100.
- Giá chưa biết là `UNPRICED` (không phải 0); tổng có dòng `UNPRICED` thì cũng `UNPRICED`.
- OCR: 0 vì đang tắt, không phải vì đã biết giá.
- Hạn mức Function của Vercel: `UNVERIFIED`.

Số thật: `BLOCKED (DEC-08)`; usage và giá: `PENDING (DEC-09)`.

| id | Mục | Giá trị | Đơn vị | Trạng thái | basis | Ghi chú |
|---|---|---:|---|---|---|---|
| `ai.callsPerDay` | Provider calls per day (min of quotas) | 40 | calls/day |  | assumption |  |
| `ai.callsPerMonth` | Provider calls per month | 1200 | calls/month |  | assumption |  |
| `ai.providerDailyUsage` | Provider free daily limit used | 80 | % of daily limit | warn | assumption |  |
| `ai.providerMinuteUsage` | Provider free per-minute limit used at peak | 75 | % of per-minute limit | warn | assumption |  |
| `ai.mtokIn` | Input tokens per month | 3.6 | MTok/month |  | assumption |  |
| `ai.mtokOut` | Output tokens per month | 1.44 | MTok/month |  | assumption |  |
| `ai.costUsdMonth` | AI model cost per month | UNPRICED | USD/month |  | assumption |  |
| `ocr.costUsdMonth` | OCR cost ceiling per month | 0 | USD/month |  | source | OCR disabled: 0 because nothing runs, not because the price is known |
| `total.costUsdMonth` | Total variable cost per month (AI + OCR) | UNPRICED | USD/month |  | assumption | Egress and function usage are quota usage, not priced here |
| `egress.dashboardUncachedGbMonth` | Estimate from assumptions: Dashboard snapshot builds on cache misses (fixture M); operations/day x dashboard share x snapshot calls x miss rate | 40.646 | GB/month |  | assumption |  |
| `egress.otherRoutesGbMonth` | Estimate from assumptions: other routes (response bytes used as proxy for DB bytes) | 18.75 | GB/month |  | assumption |  |
| `egress.backupGbMonth` | Backup download | 3 | GB/month |  | assumption |  |
| `egress.uncachedGbMonth` | Estimate from assumptions: uncached egress per month (snapshot misses + other routes + backup) | 62.396 | GB/month |  | assumption |  |
| `egress.uncachedUsage` | Uncached egress vs free uncached limit | 1247.921 | % of uncached limit | shed | assumption |  |
| `egress.cachedGbMonth` | Supabase cached egress per month | UNVERIFIED | GB/month |  | public-pricing-unverified | Needs Supabase usage (PENDING DEC-09); not derived from the Dashboard cache |
| `egress.cachedUsage` | Cached egress vs free cached limit | UNVERIFIED | % of cached limit |  | public-pricing-unverified |  |
| `functions.invocationsMonth` | Function invocations per month (requests + cron) | 609000 | invocations/month |  | assumption |  |
| `functions.limitUsage` | Function invocations vs plan limit | UNVERIFIED | % of plan limit |  | assumption |  |

Egress cached và uncached được tính riêng, không cộng thành một quỹ. `UNPRICED` = chưa biết giá (không phải 0); `UNVERIFIED` = chưa xác minh hạn mức.

## Mức tải bền vững công bố

`BLOCKED (DEC-08)`.

**Chưa có mức bảo đảm 30 hay 50 người đồng thời; stress 100 VU chỉ thăm dò.** Mức công bố chỉ được điền sau khi
expected và peak đạt SLO ở ≥ 3 lần chạy lặp lại, còn dư địa tài nguyên, trên môi trường tách biệt.

## Giới hạn đã biết của công cụ tải

- Điều kiện dừng của runner: lỗi (5xx, timeout, lỗi mạng, redirect, lỗi đọc body) > 2% trong 60 giây; `auth_mismatch` (401, 403 hoặc 3xx trên route đã khai báo cho vai trò); số request đang xử lý tăng liên tục (giá trị nhỏ nhất của 150 giây cuối lớn hơn giá trị lớn nhất của 150 giây đầu); ở chế độ open-loop, `inflight_cap` (2 × VU cao điểm, đổi bằng `--max-inflight`); chạm `--max-requests`.
- **Khoảng trống đã biết:** runner không có điều kiện dừng theo p95 và không dừng theo tỷ lệ 429. Lỗi 429 vẫn được đếm trong báo cáo nhưng không tự dừng lần chạy; người chạy phải theo dõi.
- Smoke phục hồi sau khi dừng là **thủ công**: runner không tự chạy.
- **Percentile không tính mẫu timeout.** Khi so p95 với SLO, đọc kèm số timeout của cùng lần chạy; p95 có thể đẹp hơn thực tế khi có timeout.
- **Open loop bỏ qua ramp** và không bù độ trôi của sleep; số RPS đạt được có thể thấp hơn mục tiêu.
- Không có `--out` thì NDJSON và tóm tắt cùng ra stdout; dòng cuối là tóm tắt. Luôn truyền `--out` khi chạy thật.
- Chỉ GET. Kịch bản cuối tháng `runnable: false`. Lát AI chỉ `GET /api/ai/suggestions`.
- Một tiến trình Node; ở 100 VU có thể tự thành nút cổ chai (ghi CPU máy chạy).

## Lệnh chạy khi có môi trường (chỉ để tham khảo)

> **Cảnh báo: không chạy khi chưa có môi trường tách biệt (DEC-08).** Với `PERF_PRODUCTION_DB_REF` đặt đúng ref
> production, cấu hình hôm nay bị `perf:load run` từ chối trước mọi `fetch` vì `NUXT_NONPROD_DB_REF` trên máy dev bằng
> project ref production; đó là chủ đích. Guard chỉ so các giá trị người chạy đặt trong môi trường của runner (cùng ref
> trong `SUPABASE_URL`/`NUXT_PUBLIC_SUPABASE_URL` nếu có); nó không thấy app đích thật sự dùng DB nào. **App đích phải tự
> được khởi động với DB tách biệt.** Không chạy `perf:load run`
> hay `perf:measure run` với localhost hay bất kỳ đích nào khác khi DB phía sau là production.

Dry-run, không mạng, an toàn:

```bash
npm run perf:load -- plan --scenario expected
npm run perf:cost -- --assumptions scripts/perf/cost-assumptions.json --fixture M --format md
```

Chạy thật, chỉ khi đủ điều kiện guard (`PERF_LOAD_ALLOW`, `PERF_LOAD_DB_REF`, `PERF_PRODUCTION_DB_REF`, `NUXT_NONPROD_DB_REF`,
cookie theo vai trò `PERF_LOAD_COOKIE_<ROLE>`) và file route theo [`scripts/perf/load/routes.example.json`](../../../scripts/perf/load/routes.example.json):

```bash
npm run perf:load -- run --scenario expected --base-url <URL môi trường tách biệt> \
  --routes <file route> --i-confirm-isolated-environment --sha <git sha> --out <file ndjson>
```

Ba lần cho expected và peak; mỗi lần ghi lại seed (`--seed`).

---
type: Verification Record
title: "Modular Monolith AI foundation — rollout decision template (current: NO-GO)"
status: draft
tags: [architecture, rollout, release, verification, blocked]
---

# Quyết định rollout pilot — mẫu

Mẫu theo [design §13.8](./design.md#138-pr-08--mm-0708-công-cụ-tải-có-chặn-mô-hình-chi-phí-và-mẫu-quyết-định-rollout)
và [brief §11](./brief.md) "Quy tắc phát hành", "Quay lui". Go/no-go là quyết định của chủ dự án sau khi có bằng chứng.

## Kết luận hiện tại: bước 3 đã bật (v1.1.4, 31/12/2026); NO-GO cho các bước còn lại

Bước 3 (`NUXT_DASHBOARD_SNAPSHOT_V2`) lên trước bước 1 và 2, chủ dự án duyệt riêng dù chưa đo tải, để cảnh báo quá hạn không
mất nợ năm 2026 từ 01/01/2027. Bằng chứng: [Phát hành v1.1.4](./verification.md#phát-hành-v114-31122026).

Các bước còn lại chưa đủ bằng chứng: kiểm tra trên tòa QA mới xong một phần, số tải và chi phí
`BLOCKED (DEC-08)` hoặc `PENDING (DEC-09)`, chưa có phê duyệt release riêng. Các cờ còn lại giữ **tắt** ở production.
Mức bằng chứng V1–V8 của từng PR: xem [verification](./verification.md).

## (a) Thứ tự bật cờ và công tắc tắt

Mỗi bước theo dõi ít nhất một chu kỳ nghiệp vụ phù hợp trước bước sau. Công tắc tắt của bước là chính cờ của bước đó,
**trừ bước 5** (công tắc là `NUXT_AI_CHAT_ENABLED=false`, xem dưới bảng).

**Đổi cờ = đổi biến môi trường trên Vercel rồi redeploy.** Vercel chỉ áp biến môi trường cho deployment mới, nên đổi biến mà
không redeploy thì đường cũ vẫn chạy. Quay lui dùng "Redeploy" bản hiện tại: không cần build code mới hay sửa code. Thời gian
quay lui gồm cả một lần build và deploy (thường vài phút; ghi thời gian thật của lần redeploy gần nhất vào phê duyệt release).

| Bước | Bật | Điều kiện đi trước | Công tắc tắt |
|---|---|---|---|
| 1 | `NUXT_API_PERF_SAMPLE_RATE` nhỏ (đề xuất 0,05, chờ chủ dự án) | không | đặt lại `0` (mặc định) |
| 2 | `NUXT_PUBLIC_PROPERTY_SUMMARY_V2=true` | bước 1 theo dõi xong | `NUXT_PUBLIC_PROPERTY_SUMMARY_V2=false` |
| 3 | `NUXT_DASHBOARD_SNAPSHOT_V2=true` | áp migration `20261221090000` (sau hoặc độc lập với R-019) | `NUXT_DASHBOARD_SNAPSHOT_V2=false` (quay về RPC v1) |
| 4 | `NUXT_BUILDING_FINANCE_SUMMARY=true` | bước 3; quyết định `billing.read` hay `finance.read` | `NUXT_BUILDING_FINANCE_SUMMARY=false` |
| 4b | `NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI=true` | bước 2 và 4 (bước 4 tắt thì bố cục mới không có khối công nợ) | `NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI=false` (về bố cục cũ) |
| 5 | `NUXT_AI_CHAT_ENABLED=true` **và** `NUXT_AI_READ_PILOT=true`, với `NUXT_AI_MODEL_ENABLED=false` (chỉ câu xác định) | `NUXT_AI_CHAT_ENABLED` mặc định tắt ở production và mọi đường pilot đều kiểm cờ này, nên `NUXT_AI_READ_PILOT=true` một mình không có tác dụng; áp migration `20261222090000` sau R-019; lên lịch hàm dọn | `NUXT_AI_CHAT_ENABLED=false` (có thể kèm `NUXT_AI_READ_PILOT=false`); **không** dùng `NUXT_AI_READ_PILOT=false` một mình |
| 6 | `NUXT_AI_MODEL_ENABLED=true` | bước 5 theo dõi xong; quyết định opt-in trả phí | `NUXT_AI_MODEL_ENABLED=false` |
| Toàn bộ | — | — | `NUXT_AI_CHAT_ENABLED=false` tắt toàn bộ trợ lý (cũng là công tắc quay lui của điều kiện bước 5) |

**Bước 5: hai cờ lên cùng một lần deploy, không bao giờ tắt pilot khi chat còn bật.** Trong `streamAiChat`
(`server/services/ai/chat.ts`), khi `NUXT_AI_CHAT_ENABLED=true` mà `NUXT_AI_READ_PILOT=false`, lượt chat đi vào **đường LLM
cũ** (`streamText`). Đường này không xét `NUXT_AI_MODEL_ENABLED`, không qua quota theo lần gọi provider của PR 07
(10/người/ngày, 15/phút, 40/ngày) và route chỉ yêu cầu đăng nhập, không kiểm capability. Vì vậy:

- `NUXT_AI_CHAT_ENABLED=true` và `NUXT_AI_READ_PILOT=true` lên production trong **cùng một** deploy; không bật chat trước.
- Không bao giờ đặt `NUXT_AI_READ_PILOT=false` trong khi `NUXT_AI_CHAT_ENABLED` còn `true`. `NUXT_AI_READ_PILOT=false` một
  mình **không** phải công tắc tắt: nó mở đường LLM cũ cho mọi người dùng nội bộ.
- Công tắc tắt của bước 5 là `NUXT_AI_CHAT_ENABLED=false` (rồi redeploy).

Hành vi của đường cũ là việc ngoài PR 08 (đổi `server/**`); chủ dự án quyết định có sửa không (mục X-6).

`NUXT_AI_MODEL_ENABLED` hiện mặc định **tắt ở production nếu không đặt** và bật ở môi trường khác (design §13.7, M-1).
Chủ dự án cần kiểm `.env.example` có khóa này và ghi chú hành vi mặc định (mục X-3 bên dưới); agent soạn mẫu này không đọc file `.env*`.

## (b) Bảng go/no-go

Tiêu chí go cho một bước: V1–V3 PASS; V4 PASS cho migration của bước; V5 PASS cho BI của bước; không có P0 mở; số tải
và chi phí của bước không còn BLOCKED; có phê duyệt release riêng. **No-go hoặc quay lui ngay** khi sai quyền, sai tiền,
gọi model trả phí, hoặc dự toán vượt 95% hạn mức.

| Bước | V1–V3 | V4 (migration/cloud) | V5 (BI, trình duyệt) | Tải và chi phí | P0 mở | Phê duyệt release | Go/no-go |
|---|---|---|---|---|---|---|---|
| 1 `NUXT_API_PERF_SAMPLE_RATE` | PASS (PR 03) | N/A | PENDING | `BLOCKED (DEC-08)` | không ghi nhận | PENDING | **NO-GO** |
| 2 `NUXT_PUBLIC_PROPERTY_SUMMARY_V2` | PASS (PR 04) | N/A | PENDING (checklist trình duyệt, V7 parity tòa QA) | `BLOCKED (DEC-08)` | không ghi nhận | PENDING | **NO-GO** |
| 3 `NUXT_DASHBOARD_SNAPSHOT_V2` | PASS (PR 05) | PASS (30/12/2026) | BI-02 PASS trên Dashboard; BI-06 PASS 01/01/2027, trừ hủy rồi phát hành lại | `BLOCKED (DEC-08)`, chủ dự án chấp nhận | không ghi nhận | Duyệt 31/12/2026 | **GO, đã bật 31/12/2026** |
| 4 `NUXT_BUILDING_FINANCE_SUMMARY` | PASS (PR 05) | PENDING (repository Finance chưa kiểm trên DB thật) | PENDING | `BLOCKED (DEC-08)` | không ghi nhận | PENDING | **NO-GO** |
| 4b `NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI` | PASS (PR 06) | PENDING (truy vấn nhiều tòa chưa chạy trên DB thật) | PENDING (mới xem bằng dữ liệu mẫu) | `BLOCKED (DEC-08)` | không ghi nhận | PENDING | **NO-GO** |
| 5 `NUXT_AI_READ_PILOT` | PASS (PR 07) | PENDING (migration quota, fixture SQL, lịch dọn) | PENDING (BI-01, BI-05, BI-08) | `BLOCKED (DEC-08)` (đường LLM thật) và `PENDING (DEC-09)` | không ghi nhận | PENDING | **NO-GO** |
| 6 `NUXT_AI_MODEL_ENABLED` | PASS (PR 07) | PENDING | PENDING | `BLOCKED (DEC-08)`, `PENDING (DEC-09)` | không ghi nhận | PENDING | **NO-GO** |

Điều kiện chung còn mở: chưa có DB riêng (DEC-08); DEC-11 đã duyệt 23/12/2026, PR 06 xong code (§13.6).

## (c) Quay lui (brief §11)

1. Khi sai quyền, sai tiền, gửi nhầm hoặc có phí ngoài chính sách: ngừng đường liên quan ngay bằng cách tắt cờ của bước đó
   (bước 5 và mọi sự cố của trợ lý: `NUXT_AI_CHAT_ENABLED=false`, không phải `NUXT_AI_READ_PILOT=false` một mình) trên
   Vercel, **rồi redeploy** bản hiện tại (không cần build code mới). Đường cũ chạy tiếp cho tới khi bản redeploy lên xong.
2. Khi lỗi hiệu năng: dừng mở rộng và xác minh lại baseline ([baseline](./baseline.md)); tắt cờ nếu cần.
3. Trở về bản đọc an toàn, hoặc khóa thao tác nếu đường cũ cũng không an toàn.
4. **Giữ migration đã áp** (hàm mới vô hại khi cờ tắt). Không xóa đường cũ trước khi hết thời gian theo dõi và không còn caller.
5. Giữ nguyên giao dịch đã commit và khóa idempotency; **đối soát trước khi retry**.
6. **Không rollback dữ liệu tiền bằng cách ghi đè bản backup.**

## (d) Đánh đổi chấp nhận có điều kiện (PR 07, giữ lại, không sửa trong PR 08)

- **F-1 — circuit không mở khi provider chỉ lỗi ở bước sau.** Trong `streamPilotTurn` (`server/services/ai/pilot-chat.ts`),
  phản hồi `ok` đầu tiên của lượt ghi circuit thành công và đặt lại bộ đếm lỗi. Lỗi ở bước sau (sau bước tool) vẫn được ghi ở cuối
  lượt nhưng bộ đếm chỉ lên 1, nên một provider chỉ lỗi ở các bước tool sẽ không bao giờ đạt ngưỡng 5 để mở circuit.
  Chi phí bị chặn bởi quota theo lần gọi (40/ngày toàn hệ thống, 15/phút, 10/người/ngày); hậu quả xấu nhất là tiêu hết quota
  ngày cho các lượt thất bại. **Tín hiệu theo dõi:** tỷ lệ `ai.request` `failed` có `sent > 0`; quá 20% trong một ngày
  (ngưỡng đề xuất, chờ chủ dự án) ⇒ tắt `NUXT_AI_MODEL_ENABLED`. **Điều kiện mở lại:** trước khi bật bước 6 cho nhóm rộng
  hơn, hoặc khi tín hiệu vượt ngưỡng.
- **M-3 — đã sửa 23/12/2026.** Câu occupancy toàn phạm vi nay từ chối khi người hỏi thiếu `dashboard.read`; câu hỏi về một tòa
  vẫn chỉ cần `rooms.read`. Gợi ý "Còn bao nhiêu phòng trống?" ngoài màn hình tòa cũng đòi `dashboard.read`. Không role hiện
  tại nào đổi hành vi.

Hai mục này cũng được ghi trong [design §13.8](./design.md#138-pr-08--mm-0708-công-cụ-tải-có-chặn-mô-hình-chi-phí-và-mẫu-quyết-định-rollout).

## (e) Checklist cho chủ dự án

Gom nguyên văn mọi dòng `- [ ]` trong "Checklist cho chủ dự án" và "Câu hỏi cho chủ dự án" của PR 02, 03, 05, 07, 08 cùng
các mục PENDING của PR 04 ("Checklist trình duyệt…" và "Trước khi bật cờ `propertySummaryV2`") trong
[verification](./verification.md), nhóm theo bước rollout. Mã `C-<PR>-<n>` (`C-04b-<n>` = nhóm "Trước khi bật cờ `propertySummaryV2`" của PR 04) = dòng checklist thứ n của PR đó; `Q-<PR>-<n>` =
câu hỏi thứ n (nguồn là gạch đầu dòng, ở đây có ô để ghi quyết định). Mỗi dòng dẫn về mục gốc.

#### Bước 0 — Điều kiện chung trước mọi cờ

- [ ] **C-02-1** Sau merge: GitHub Actions, workflow backup, `Run workflow` (`workflow_dispatch`), rồi chạy drill. Mong đợi: drill PASS hoặc CHANGED, không có `table missing` hay `bucket copied short`. ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [ ] **C-02-2** Đặt `NUXT_NONPROD_DB_REF=<project ref của production>` trên máy dev và máy chạy E2E (hiện chưa có DB thử riêng, DEC-08). Guard chỉ xác nhận DB đích, không ngăn ghi vào production. ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [x] **C-02-3** (31/12/2026: không có cảnh báo) Mở log production sau deploy: tìm `[runtime-identity]`; không có cảnh báo nghĩa là `VERCEL=1` đúng. ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [x] **C-02-4** (đã áp 31/12/2026, không áp dòng revoke toàn cục) Duyệt migration R-019, chạy `supabase/verification/r019_client_grants_snapshot.sql` để chụp trạng thái trước, chạy fixture `supabase/tests/r019-client-grants.sql` (dán nội dung migration vào vị trí đánh dấu), rồi áp theo W5b-4; quyết định dòng revoke toàn cục khỏi PUBLIC. ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [x] **C-02-5** (31/12/2026: 900 giây) Supabase Dashboard, Authentication, rút thời hạn JWT expiry (access token). ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [ ] **C-02-6** Trên thiết bị thật: đăng nhập A, tạo nháp, logout, đăng nhập B: không còn nháp và dữ liệu cũ của A; thử thêm back/forward và hai tab. Hai hành vi chủ ý: logout ở tab B cũng xóa nháp đang mở ở tab A của cùng người dùng; đổi người dùng chỉ xóa `useState` (ví dụ tiêu đề header `app-header-title`) khi trang được mount lại. ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [ ] **C-02-7** Quyết định TTL của báo cáo đã chốt (300 giây hiện tại) và mục chấp nhận rủi ro 15 giây ở trên (PR 05). ([nguồn](./verification.md#checklist-cho-chủ-dự-án))
- [ ] **Q-08-1** Xem báo cáo plan PR 08 và [rollout-decision](./rollout-decision.md) mục (e). ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-3))
- [ ] **Q-08-2** Khi nào cấp môi trường tách biệt (DEC-08) và số usage/giá (DEC-09)? ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-3))
- [ ] **C-08-1** Cấp DB và runtime tách biệt (DEC-08) trước khi chạy `perf:load run`; không chạy với production hay DB dùng chung. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-4))
- [ ] **C-08-2** Cung cấp usage Supabase/Vercel và bảng giá để điền các ô PENDING (DEC-09). ([nguồn](./verification.md#checklist-cho-chủ-dự-án-4))
- [ ] **C-08-3** Duyệt các mục checklist trong [rollout-decision](./rollout-decision.md) mục (e). ([nguồn](./verification.md#checklist-cho-chủ-dự-án-4))
- [ ] **C-05-5** Xác nhận không có tích hợp Supabase GitHub tự động áp `supabase/migrations` khi merge (CI của repo không có); quan trọng cho R-019 và các file migration v2. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))

#### Bước 1 — `NUXT_API_PERF_SAMPLE_RATE`

- [ ] **Q-03-1** Định nghĩa "tổng phải thu" cho cửa sổ fixture (10–12/2026): hiện lấy tổng phát hành không tính `void` (142.700.000), tỷ lệ thu 87,2%. Xác nhận hay đổi. ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án))
- [ ] **Q-03-2** Có cho đặt `NUXT_API_PERF_SAMPLE_RATE` nhỏ (ví dụ 0,05) trên production để có p95 thật không? Log tăng theo tỷ lệ; mặc định vẫn 0. ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án))
- [x] **C-03-1** (đạt 30/12/2026) Chạy `npx playwright test --project=qa mm03-perf-timing` trên máy có phiên E2E, đính kèm `mm03-perf.json`. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-1))
- [ ] **C-03-2** Khi có môi trường tách biệt: đặt `NUXT_API_PERF_SAMPLE_RATE=1`, chạy `npm run perf:measure -- run --base-url … --routes … --i-confirm-isolated-environment` cho ba luồng (Dashboard, Building Detail, danh sách công nợ), ghi vào [baseline §10](./baseline.md). ([nguồn](./verification.md#checklist-cho-chủ-dự-án-1)) Ghi chú PR 08: chỉ chạy khi chính app đích dùng DB tách biệt; `perf:measure` không có guard DB.
- [ ] **C-03-3** Xác nhận một dòng log mẫu trên runtime Vercel có `route` dạng template. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-1))
- [ ] **C-03-4** Trả lời hai câu hỏi ở trên. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-1))

#### Bước 2 — `NUXT_PUBLIC_PROPERTY_SUMMARY_V2`

- [x] **C-04-1** (đạt 30/12/2026) 360, 768, 1440 px: ô "Đang ở" hiện `{occupied}/{total}`, không xuống dòng, tràn hay cuộn ngang; cao bằng ô "Phòng" và "Dịch vụ". ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04-2** Giới hạn mạng: skeleton hiện, không nhảy bố cục khi có số. Bấm làm mới: số cũ giữ nguyên, không quay về skeleton. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04-3** Tòa có phòng archived: ô "Phòng" bằng `total` của ô "Đang ở" (ví dụ 16 và 14/16), không còn lệch số khi cờ bật. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [x] **C-04-4** (đạt 30/12/2026) Chặn `/api/buildings/*/summary` trong DevTools: hiện "— Không tải được", không hiện `0`. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04-5** Tòa chưa có phòng hiện "— Chưa có phòng"; liên kết "Thêm phòng" vẫn dùng được. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04-6** Bàn phím: thứ tự Tab không đổi; VoiceOver đọc "Đang ở, 14/16 phòng" hoặc lý do, không đọc dấu gạch; khi đang tải đọc "Đang tải". ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04-7** Dark mode: giá trị, nhãn mờ và skeleton đủ tương phản. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [x] **C-04-8** (đạt 30/12/2026) So số với dòng của tòa trên Dashboard (cờ bật): `total` phải khớp, đã loại phòng archived. Ghi chênh lệch so với cờ tắt. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [x] **C-04-9** (đạt 30/12/2026) Cờ tắt: ô hiện `0` như trước, Network không có request `/summary`. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04-10** Ghi kết quả vào mục này và cập nhật R-021 khi bật cờ production. ([nguồn](./verification.md#checklist-trình-duyệt-cho-chủ-dự-án-đặt-nuxt_public_property_summary_v2true-mở-dashboardbuildingstòa-qa))
- [ ] **C-04b-1** Xác nhận trên trình duyệt ô "Phòng" và "Đang ở" khớp `total` trên tòa có phòng archived (sửa I2 của review cuối). ([nguồn](./verification.md#trước-khi-bật-cờ-propertysummaryv2))
- [x] **C-04b-2** Khối lượng cảnh báo: `console.warn('[property] UNKNOWN_ROOM_STATUS')` ở Dashboard chỉ ghi một lần cho mỗi bản cache (20 giây), không lặp lại khi trúng cache (sửa 23/12/2026, có test). ([nguồn](./verification.md#trước-khi-bật-cờ-propertysummaryv2))
- [x] **C-04b-3** Hero: trạng thái "Không tải được" có nút "Thử lại", chỉ tải lại số của ô này và giữ focus bàn phím (sửa 23/12/2026, có test component; chưa xem trên trình duyệt, kiểm cùng C-04-4). ([nguồn](./verification.md#trước-khi-bật-cờ-propertysummaryv2))
- [ ] **C-04b-4** Test phạm vi manager được gán (200 kèm occupancy) đã có; xác nhận thêm bằng phiên manager thật trên tòa QA. ([nguồn](./verification.md#trước-khi-bật-cờ-propertysummaryv2))
- [ ] **C-04b-5** Hoàn tất checklist trình duyệt ở trên và ghi kết quả. ([nguồn](./verification.md#trước-khi-bật-cờ-propertysummaryv2))

#### Bước 3 — migration snapshot v2 và `NUXT_DASHBOARD_SNAPSHOT_V2`

- [x] **Q-05-2** (30/12/2026: áp trước R-019) Thứ tự áp migration `20261221090000` và R-019 (`20261220150000`): hai migration độc lập; đề xuất áp sau R-019. ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-1))
- [x] **C-05-1** (Đã áp 30/12/2026, trước R-019) Duyệt migration `20261221090000_dashboard_source_snapshot_v2.sql` (sau hoặc độc lập với R-019); chạy `supabase/tests/mm05-dashboard-snapshot-v2.sql` trong transaction rollback trước, rồi mới áp; kiểm kế hoạch truy vấn hóa đơn mang sang. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))
- [x] **C-05-2** (31/12/2026) Bật `NUXT_DASHBOARD_SNAPSHOT_V2=true`; log không có `[dashboard] SNAPSHOT_V2_MISSING`. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))
- [x] **C-05-3** (BI-02 đạt trên Dashboard 31/12/2026; BI-06 đạt [01/01/2027](./verification.md#bi-06-sau-khi-sang-năm-2027-01012027), trừ hủy rồi phát hành lại) Trên tòa QA: BI-02 (bấm mục quá hạn của tòa, ra đúng các dòng và kỳ của hóa đơn). BI-06: xem lại Dashboard và danh sách trong khoảng 01–10/01/2027, sau khi đã bật v2. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))
- [ ] **C-05-4** Trình duyệt 360 và 1440 px: danh sách hóa đơn với "Tất cả năm", nhãn "Từ MM/YYYY", focus bàn phím; cổng khách thuê hiện "quá hạn" cho hóa đơn trả một phần. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))

#### Bước 4 — `NUXT_BUILDING_FINANCE_SUMMARY`

- [ ] **Q-05-1** `billing.read` có đủ để quản lý xem Finance của tòa không, hay cần quyền `finance.read` riêng? ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-1))
- [ ] **C-05-6** Quyết định: `billing.read` có đủ cho Finance không; TTL báo cáo đã chốt; rủi ro thu hồi tài khoản 15 giây. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))
- [ ] **C-05-7** Sau khi chọn: bật `NUXT_BUILDING_FINANCE_SUMMARY=true`, gọi `/api/buildings/<qa>/summary` và so `closingBalanceVnd` với "Còn thu" của Dashboard. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-2))

#### Bước 5 — migration quota và `NUXT_AI_READ_PILOT`

- [ ] **Q-07-2** Xác nhận giới hạn người dùng 10 lần gọi provider/ngày. ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-2))
- [ ] **C-07-1** Duyệt và áp `20261222090000_ai_provider_call_quota.sql` sau R-019; chạy `supabase/tests/mm07-ai-provider-call-quota.sql` trong transaction rollback trước. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))
- [ ] **C-07-2** Lên lịch hàm dọn `cleanup_ai_provider_calls`. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))
- [ ] **C-07-3** Ở môi trường thử: bật `NUXT_AI_READ_PILOT=true` và, vì build production mặc định tắt model, đặt `NUXT_AI_MODEL_ENABLED=true`; không thấy `[ai] PROVIDER_CALL_QUOTA_MISSING`; hỏi BI-01 trên Vĩnh Tân QA, so với Dashboard và Building Detail. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))
- [ ] **C-07-5** BI-01/03/05/08 trong trình duyệt trên tòa QA; dev chat ở 360 và 1440 px cùng focus bàn phím. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))
- [ ] **C-07-7** Quyết định các câu hỏi ở trên. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))

#### Bước 6 — `NUXT_AI_MODEL_ENABLED`

- [ ] **Q-07-1** Có bỏ opt-in model trả phí toàn cục (`aiAllowPaidPrimary`) không? ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-2))
- [ ] **Q-07-3** Có xác nhận model Google nào là miễn phí để dùng trong pilot không? ([nguồn](./verification.md#câu-hỏi-cho-chủ-dự-án-2))
- [ ] **C-07-4** BI-08: đặt `NUXT_AI_MODEL_ENABLED=false`, rồi `NUXT_AI_GLOBAL_DAILY_LIMIT=1`; câu xác định vẫn trả lời, câu cần LLM nhận câu dự phòng; Dashboard, phòng, báo cáo không bị ảnh hưởng. ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))
- [ ] **C-07-6** Đối chiếu số dòng `ai_provider_calls` trong ngày với số request OpenRouter ghi nhận (BLOCKED DEC-08 đến khi có môi trường). ([nguồn](./verification.md#checklist-cho-chủ-dự-án-3))

#### Bổ sung từ các mục khác của verification (không nằm trong số đếm nguồn)

Các mục này có trong tài liệu nhưng không phải dòng `- [ ]` của mục nguồn; thêm để không bỏ sót.

- [ ] **X-1** Thời hạn signed URL (MM-G18, DEC-10): `SIGNED_URL_TTL` có trần 600 giây, ảnh giấy tờ tùy thân 300 giây; URL đã cấp vẫn dùng được tới hết hạn sau khi thu hồi quyền. Khoảng trễ này là đề xuất, chờ Security xác nhận (DEC-10). ([nguồn](./verification.md#kết-quả-theo-gap), dòng MM-G18; quy tắc ở [design](./design.md))
- [ ] **X-2** Hàng có mốc thời gian ở tương lai trong `ai_provider_calls` sẽ chặn quota theo phút: ghi chú rollout của migration `20261222090000_ai_provider_call_quota.sql`; kiểm bảng trước khi bật bước 5 và khi dọn. ([nguồn](./verification.md#kết-quả-theo-mục-2), dòng migration quota)
- [ ] **X-3** (F-2) Kiểm `.env.example` có `NUXT_AI_MODEL_ENABLED` và ghi chú: công tắc model nay mặc định **tắt ở production** nếu không đặt, bật ở môi trường khác. Đặt `NUXT_AI_MODEL_ENABLED=true` chỉ ở bước 6 (và ở môi trường thử khi kiểm BI). Agent không đọc file `.env*` nên chưa xác nhận. ([nguồn](./verification.md#kết-quả-theo-mục-2), dòng `NUXT_AI_MODEL_ENABLED` mặc định)
- [ ] **X-4** Rủi ro chấp nhận có điều kiện F-1 ở mục (d) (M-3 đã sửa 23/12/2026): xác nhận ngưỡng 20% và điều kiện mở lại. ([nguồn](./design.md#138-pr-08--mm-0708-công-cụ-tải-có-chặn-mô-hình-chi-phí-và-mẫu-quyết-định-rollout))
- [ ] **X-5** Duyệt cách chạm guard của runner tải: `PERF_PRODUCTION_DB_REF` và `PERF_LOAD_DB_REF` khác nhau, cộng `NUXT_NONPROD_DB_REF` khớp; nếu runner có `SUPABASE_URL`/`NUXT_PUBLIC_SUPABASE_URL` thì ref trong URL phải là `PERF_LOAD_DB_REF`; chỉ GET; Node thuần, không k6; giá chưa biết là `UNPRICED`. **Guard là xác nhận của người chạy, không phải phát hiện:** nó chỉ so các giá trị người chạy đặt trong môi trường của runner và không thấy app đích thật sự dùng DB nào. App đích phải tự được khởi động với DB tách biệt. Danh sách quyết định của người lập plan ở design §13.8. ([nguồn](./design.md#138-pr-08--mm-0708-công-cụ-tải-có-chặn-mô-hình-chi-phí-và-mẫu-quyết-định-rollout))
- [ ] **X-6** Công tắc tắt bước 5 là `NUXT_AI_CHAT_ENABLED=false`; `NUXT_AI_CHAT_ENABLED` và `NUXT_AI_READ_PILOT` lên cùng một deploy; không tắt `NUXT_AI_READ_PILOT` khi chat còn bật. Quyết định có sửa đường LLM cũ trong `server/services/ai/chat.ts` (không xét `NUXT_AI_MODEL_ENABLED`, không qua quota theo lần gọi của PR 07, route chỉ `requireAuth`) để nó tôn trọng công tắc model hoặc từ chối ở production khi pilot tắt (việc ngoài PR 08). ([nguồn](#a-thứ-tự-bật-cờ-và-công-tắc-tắt))
- [ ] **X-7** Mọi lần đổi cờ trên Vercel cần redeploy; ghi thời gian một lần redeploy bản hiện tại để biết thời gian quay lui thật. ([nguồn](#a-thứ-tự-bật-cờ-và-công-tắc-tắt))
- [ ] **X-8:** thêm `NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI=false` vào `.env.example` (agent không được đọc file `.env*`), rồi xem Dashboard và trang tòa nhà với cờ bật trên tòa QA, so số công nợ với danh sách hóa đơn (PR 06).

### Kiểm đủ checklist

| Phép đếm | Số |
|---|---:|
| Dòng `- [ ]` trong các mục nguồn của `verification.md` ("Checklist cho chủ dự án" PR 02, 03, 05, 07, 08; "Checklist trình duyệt…" và "Trước khi bật cờ `propertySummaryV2`" của PR 04) | 41 |
| Dòng gạch đầu dòng trong "Câu hỏi cho chủ dự án" (PR 03: 2, PR 05: 2, PR 07: 3, PR 08: 2) | 9 |
| **Tổng nguồn** | 50 |
| Dòng gom `C-…` và `Q-…` trong file này còn mở | 50 |
| Dòng bổ sung `X-…` (không thuộc số đếm nguồn) | 8 |

Lệnh kiểm (chạy ở thư mục bundle):

```bash
awk '/^### /{s=($0 ~ /^### (Checklist|Trước khi bật)/)} s&&/^- \[ \]/{n++} END{print n}' verification.md
awk '/^### /{s=($0 ~ /^### Câu hỏi cho chủ dự án/)} /^## /{s=0} s&&/^- /{n++} END{print n}' verification.md
grep -c '^- \[ \] \*\*[CQ]-' rollout-decision.md
```

Không có mục nào bị gộp: mỗi dòng nguồn có đúng một dòng gom. PR 02 không có mục "Câu hỏi cho chủ dự án"; mục "Mục chấp
nhận rủi ro" của PR 02 (rủi ro 15 giây) được phủ bởi C-02-7. Lệnh `grep -c '^- \[ \]'` trên toàn `verification.md` ra 41:
mọi dòng `- [ ]` của `verification.md` đều nằm trong các mục nguồn, khớp phần `- [ ]` của số nguồn. Q-08-1 và C-08-3 trỏ
về chính file này; vẫn gom để giữ quy tắc một dòng nguồn một dòng gom.

Kết quả chạy ngày 23/12/2026 (sau khi C-04b-2 và C-04b-3 được sửa và đánh dấu xong), theo thứ tự ba lệnh trên: `41`, `9`, `50`;
`grep -c '^- \[ \]' verification.md` ra `41`; `grep -c '^- \[ \] \*\*X-' rollout-decision.md` ra `8` (gồm X-8 của PR 06).

---
type: Verification Record
title: "Phase 01 Building and Room implementation verification"
status: draft
tags: [v2, phase-01, verification, security]
---

# Phase 01 — bằng chứng triển khai và các gate còn mở

Ngày thực hiện: 2026-12-03. Nhánh duy nhất theo yêu cầu: `docs/v2-phase00-standards-baseline`. Develop được kiểm tra ở `2d1d432dd954d4910b71f082819c6e9d0fc86b6c`; PR [#49](https://github.com/tungnguyen10/zeno-house/pull/49) còn open/unmerged ở head Phase 00 `11da7ff57f2d43cbe2decd51c9bac8c644744ed2`. CI lịch sử của head đó thành công, không thay thế CI của mã Phase 01 mới. Phase 00 chưa có acceptance/merge. Người dùng cho phép triển khai Phase 01 cùng nhánh, cài dependencies đã khóa và chạy local; chưa có lệnh chạy SQL hoặc ghi thử lên production dùng chung.

Trạng thái task chỉ nằm trong [implementation-plan](./implementation-plan.md). Thiết kế và phần capability cần nghiệm thu nằm trong [phase01-design](./phase01-design.md). Không coi source/test pass là đã triển khai database hoặc nghiệm thu toàn Phase 01.

## Delta đã triển khai trong source

- Guard trước mutation cho building/profile/contact/settings/services, room/batch/bulk, inventory, fixed/recurring/prepaid/reserve costs. Kiểm capability map và scope thật; bulk không đưa snapshot ngoài quyền vào audit. Ngoài production, tạo tòa mới bị chặn; target hiện có phải là QA hoặc được cho phép rõ ràng. Các hành động có thể đưa dữ liệu vào hàng đợi gửi người thuê dùng quy tắc chặt hơn: bắt buộc cờ QA lưu trong database.
- Middleware kiểm tra tài khoản hiện hành: đã xóa, bị khóa hoặc thay đổi vai trò không tiếp tục dùng quyền từ token cũ. Không chỉ dựa vào JWT còn hạn. Tài khoản đã qua kiểm tra được nhớ tối đa 15 giây trong tiến trình (không nhớ lỗi tra cứu hay tài khoản bị từ chối), nên thu hồi quyền có độ trễ tối đa 15 giây trên instance đang chạy.
- Clone QA gọi RPC riêng đã loại owner/lessor PII, bank/profile/assets và invoice payment snapshots. Không fallback RPC cũ. Legacy retry trả conflict cần đối soát; không trả bản sao không an toàn hoặc tạo bản thứ hai. Không sửa bản sao cũ/source.
- Worker ngoài production không claim queue chung. Worker production kiểm recipient mỗi lần thử: QA email khớp địa chỉ test; push khớp cả tenant và subscription test. Cấu hình mặc định rỗng chặn mọi QA recipient. Chưa inspect/xóa/gửi lại các queue rows cũ không có provenance.
- Setup/batch giữ operation ID theo account và intent qua reload/mất response; UI nói rõ kết quả chưa biết, chặn gửi chồng và yêu cầu đối soát khi đổi intent. RPC mới chuẩn bị kiểm fingerprint và audit trong transaction. Inventory dùng lại composable; thông báo phân biệt apply đã thành công nhưng refresh lỗi.
- PATCH bỏ trống status/default không tự đổi trạng thái phòng/tòa hoặc biểu giá/grace period. Room context lấy active contract bằng query riêng, độc lập 50 history rows; nhiều active trả conflict. Giữ code ổn định khi đổi tên phòng; fallback route cũ có phân trang.
- SQL chuẩn bị lock/invariant cho room–contract; explicit archive vẫn giữ hợp đồng. History/readings/documents chặn hard delete. Room delete + audit cùng RPC; building bulk dùng audited RPC hiện có. Aggregate bulk/correlation vẫn best effort, chưa đạt toàn bộ yêu cầu audit framework.
- Form lessor/terms có dirty guard và khóa input khi đang lưu. Readiness contract/billing và điều kiện bàn giao không bị nhập làm một. Handoff loại dữ liệu sai room/building/account, giữ manual override cùng context, meter suggestion có ngày và phải được chấp nhận rõ ràng; lỗi storage sau server commit không làm báo thất bại giả.
- Prepaid: PATCH không còn nhận chuyển trạng thái sang expired/cancelled (409); ngừng phân bổ chỉ qua thao tác xóa. Ô chọn trạng thái trong form đã bỏ.
- Trang tạo hợp đồng: bản nháp đã lưu nhưng không khớp ngữ cảnh phòng/tòa hiện tại được giữ nguyên trên server; tự động lưu bị tạm dừng cho đến khi tạo hợp đồng xong.
- Prepaid list chỉ suy trạng thái hết hạn khi đọc, không chạy global update ngoài scope; historical allocation dùng date window hiện hành, không loại dữ liệu chỉ vì lifecycle đã hết hạn.

## Kiểm thử và rà soát source

Lượt cuối sau sửa review: **4.605/4.605 tests pass trong 636 files**, JSON reporter xác nhận success, không skipped/failed; command kết thúc exit 0. Các gate thực chạy:

| Lệnh | Kết quả local |
| --- | --- |
| `npm run test:coverage -- --maxWorkers=2 --reporter=json --outputFile=…` | 4.605 pass; coverage thresholds pass |
| `npm run typecheck` | Exit 0; cảnh báo thiếu Supabase URL/key vì chưa được cấu hình |
| `npm run lint` | Exit 0; 0 errors, 1 warning `vue/no-v-html` tại `AppAiDevChat.vue` đã có trước thay đổi |
| `npm run build` | Exit 0, build complete; có cảnh báo chunk/import và cấu hình Supabase chưa có; đây là build macOS arm64, không phải artifact deploy Linux |
| `npm run knowledge:check` | Exit 0, 388 concepts / 40 index files |
| `npm run check:patterns` và `git diff --check` | Exit 0 |

Coverage được cấu hình **chỉ cho `server/services/billing/**`**: statements 75,75%, branches 62,35%, functions 81,07%, lines 82,07%. Không diễn giải đây là coverage toàn Phase 01. Node 24.16.0 phát cảnh báo experimental localStorage ở test workers; không có test bị bỏ qua vì cảnh báo đó. Dependencies dùng lockfile hiện có, không thêm package.

Các ca hồi quy đã được chạy đỏ trước sửa rồi xanh: sparse PATCH, QA outbound device, clone legacy conflict/error mapping, form save race, guard queue từ tòa allowlisted nhưng không có cờ QA, account/draft/service/meter handoff. Những test SQL dạng source contract chỉ kiểm cấu trúc, không chứng minh PostgreSQL đã chạy được.

Rà soát độc lập source đã phát hiện và yêu cầu sửa: shared-queue escape, meter suggestion tự thành baseline, draft service chưa tải xong bị bỏ, account switch đè draft, profile edit trong lúc save, localStorage lỗi sau commit, retry clone qua deployment. Mỗi nhóm có ca hồi quy; reviewer đã đọc lại source mới và xác nhận cả bảy findings được xử lý, không phát hiện regression còn lại trong phạm vi đó. Review này là static có giới hạn; không thay thế kiểm thử concurrency/database/UI thật.

## Đối chiếu AC của kế hoạch đã duyệt

| AC | Bằng chứng source chính | Giới hạn trước acceptance |
| --- | --- | --- |
| AC01 | Recheck SHA/PR/CI Phase 00 và ngoại lệ cùng nhánh ở trên | Chưa maintainer review/merge |
| AC02–04 | `phase01-write-guard`, scope/capability, namespace, service/API negative tests; mixed bulk/inventory | Cần tài khoản thật và deployed negative smoke |
| AC05 | QA clone repo/privacy contract; outbound helper + dispatcher tests; additive grants/verification | Chưa thực thi SQL, kiểm source unchanged/assets/legacy QA/queue thật |
| AC06–07 | Existing create/batch atomic fixtures, setup/readiness/profile save tests | Chưa chạy 0/20 rooms trên staging, chưa browser setup |
| AC08–09 | Operation reload/intent tests, API/repository replay/duplicate tests; SQL fixtures | Chưa DB rollback/concurrent same-key/legacy compatibility |
| AC10–11 | Inventory merge/replace/busy/guard tests; reuse RPC; setup audit/delete audit prepared | Chưa runtime lock ordering/race/audit-insert rollback; aggregate correlation còn mở |
| AC12–13 | Room context/status/history/code tests; integrity/delete SQL fixtures | Chưa race contract create/delete và catalog/trigger target |
| AC14–15 | Mounted create/form handoff, reordered fetch, draft/account/prefs, explicit dated meter choice | Chưa browser/account session thật hoặc baseline billing xuyên lifecycle |
| AC16 | Giữ snapshot/issue semantics hiện có, không backfill/effective-dated utility schema | Chưa xác minh lifecycle DOCX/invoice trên deployment |
| AC17 | UI disabled/loading/error/dirty states có component tests | Chưa 1280/768/390/320, light/dark, keyboard/focus/device/offline |
| AC18 | Filtered active lookup không phụ thuộc 50 history; preview công khai giới hạn 200 | Chưa đo latency/request count, dataset >200, aggregate QA exclusion hoặc deployed smoke |

## SQL và rollout

**Rollout thực tế 2026-12-03 (DB production dùng chung, do chủ dự án duyệt rõ ràng; không có staging).** Áp qua Supabase Management API, mỗi file một lần, không ghi `supabase_migrations.schema_migrations`: `20261208095000_phase01_room_integrity`, `20261208100000_phase01_setup_retry_integrity`, `20261208110000_phase01_room_delete_audit`, sau đó migration nền `20261205090000_qa_building_clone` và `20261208120000_phase01_qa_clone_privacy`. Preflight read-only trước khi áp: 43 phòng đều occupied, mỗi phòng đúng một hợp đồng active, không giao dịch dài, 7 marker setup cũ không có fingerprint. Sau khi áp: trigger/grant/`search_path` đúng, `phase01_qa_clone_privacy.sql` và `phase01_room_delete_audit.sql` pass, RPC clone cũ không còn gọi được bởi service role, 0 tòa QA cần rà soát. Smoke test bằng lệnh bị chặn (đổi phòng có hợp đồng sang available, xóa phòng có hợp đồng, `delete_room_with_audit`, đổi `is_qa`) đều bị từ chối đúng mã lỗi, số liệu phòng/hợp đồng/audit không đổi. Chưa chạy các fixture `supabase/tests/phase01-*.sql` vì chúng ghi rồi rollback và chỉ được phép trên staging cô lập. Hai migration nền `20261206090000_building_management_contact` và `20261208090000_cron_run_details_retention` vẫn chưa áp. Định nghĩa function cũ để rollback được giữ ngoài repo.

Chạy riêng trên staging được cho phép; không dùng bộ fixture ghi/rollback trên shared production. Không dùng local Supabase reset hoặc chạy hàng loạt lịch sử migration.

1. Kiểm database revision, backup/recovery, các migration prerequisite và granted service role trước mọi apply. Không chỉnh `database.types.ts` bằng tay.
2. `20261208095000_phase01_room_integrity.sql`: apply sau preflight dữ liệu mâu thuẫn; fixture `tests/phase01-room-integrity.sql` và hai session race theo hướng dẫn; read-only `verification/phase01_room_integrity.sql`.
3. `20261208100000_phase01_setup_retry_integrity.sql`: giữ signature; app opt-in fingerprint/atomic audit để tương thích rollout. Chạy fixture `tests/phase01-setup-retry-integrity.sql` và read-only verification tương ứng; kiểm legacy operation marker cần đối soát.
4. `20261208110000_phase01_room_delete_audit.sql`: sau integrity; chạy fixture rollback/audit failure/history/grants trong staging và read-only verification. App thiếu RPC trả 503; không fallback hard-delete thiếu audit. Giữ RPC khi rollback app.
5. `20261208120000_phase01_qa_clone_privacy.sql`: deploy app privacy trước sẽ trả 503 đến khi RPC sẵn sàng; apply SQL mới thu hồi legacy entry, chạy `verification/phase01_qa_clone_privacy.sql`. Kiểm riêng legacy QA và retry marker; không regrant RPC cũ khi rollback.
6. Refresh schema cache, generate types từ đúng catalog nếu cần, triển khai đúng app revision rồi chạy smoke quyền/QA/recipient trên dữ liệu giả. Chỉ bật QA recipient đúng email + tenant/subscription của thiết bị test sau khi kiểm chứng. Không bật worker local để xử lý queue chung.

Cần thông tin kết nối trong file `.env` local bị ignore (không chứa trong commit/log), và phiên đăng nhập QA để chạy kiểm tra có xác thực. Email/push local vẫn tắt. Bước database, backup/recovery và acceptance cần bằng chứng riêng; chưa có kết quả để đánh dấu pass.

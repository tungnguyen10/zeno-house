---
type: Development Guide
title: "testing"
status: stable
tags: [engineering, reference]
---

# Testing

The project uses Vitest for unit, service, repository, utility, and component tests.

## Commands

```bash
npm test
npm run test:watch
npm run test:coverage
```

## Test Layout

- `tests/server/billing/**`: billing rules, services, permissions, SQL/RLS assertions, audit summaries.
- `tests/server/**`: non-billing repository and service tests.
- `tests/components/**`: Vue component tests with `@vue/test-utils` and `happy-dom`.
- `tests/utils/**`: utility and route helper tests.
- `tests/__fixtures__/billing/**`: deterministic billing builders.
- `tests/__mocks__/**`: Nuxt and Supabase test doubles.

## Conventions

- Keep tests focused on one business rule per case.
- Prefer pure helpers for math/status policy tests.
- Mock repositories at service boundaries.
- Use deterministic fixtures; avoid random data.
- Put fixture overrides close to the assertion so relevant input is visible.

## Current Coverage Focus

Billing has the deepest coverage because it carries the highest financial risk:

- draft calculation and blockers
- invoice status transitions
- period status transitions
- adjustment validation
- payment and bulk-payment behavior
- permission coverage
- audit summary formatting
- SQL/RLS guard assertions

When extending billing, add tests at the rule/service layer first, then add component tests only for meaningful UI state or interaction.

## Đo baseline hiệu năng

Công cụ: `npm run perf:measure` (`scripts/perf/measure-api.mjs`, Node thuần). Chỉ chạy trên môi trường tách biệt có DB và runtime riêng (DEC-08). Không bao giờ chạy với production hoặc DB dùng chung. Không dùng `scripts/dashboard-spike*.mjs` để lấy baseline.

Tóm tắt log mẫu (không gửi request nào):

1. Đặt `NUXT_API_PERF_SAMPLE_RATE=1` (0–1, mặc định tắt) trên môi trường tách biệt để mỗi request API ghi một dòng `[api-performance]` chỉ chứa route template, không chứa đường dẫn cụ thể.
2. Lưu log ra file rồi chạy `npm run perf:measure -- summarize --log perf.log`. Dòng có route chứa UUID hoặc chữ số bị loại và đếm vào `rejectedRoutes`.

Chạy đo tuần tự (chỉ GET, một kết nối, không có chế độ đồng thời):

```bash
MEASURE_COOKIE='<cookie phiên của tài khoản thử>' \
npm run perf:measure -- run --base-url https://localhost:3000 --routes routes.json \
  --iterations 30 --i-confirm-isolated-environment
```

Host khác `localhost`/`127.0.0.1` cần thêm `--allow-host <host>` trùng host của URL. Thiếu `--i-confirm-isolated-environment` hoặc `--base-url` thì script từ chối trước mọi request. Script luôn từ chối `*.supabase.co`, `*.vercel.app`, host của `NUXT_PUBLIC_SITE_URL` và các host trong `MEASURE_DENY_HOSTS` (danh sách phân tách bằng dấu phẩy; hãy đặt tên miền production vào đây), kể cả khi có `--allow-host`. Đường dẫn trong `routes.json` phải bắt đầu bằng một dấu `/`. Redirect không được theo dõi và được tính là mẫu lỗi. Cookie chỉ đọc từ `MEASURE_COOKIE` và không bao giờ được in. Mẫu đầu của mỗi route là cold, các mẫu sau là warm.

Ví dụ `routes.json` (báo cáo chỉ in `template`, không in `path`):

```json
[
  { "template": "/api/dashboard/summary", "path": "/api/dashboard/summary" },
  { "template": "/api/buildings/:id/summary", "path": "/api/buildings/<id-trong-môi-trường-thử>/summary" }
]
```

Ghi kết quả vào bảng §10 của `docs/changes/modular-monolith-ai-foundation/baseline.md`.

## Thử tải pilot

Công cụ: `npm run perf:load` (`scripts/perf/load-run.mjs`) và `npm run perf:cost` (`scripts/perf/cost-model.mjs`).

> **Cảnh báo: không chạy `perf:load run` hay `perf:measure run` khi chưa có môi trường tách biệt (DEC-08).** Chưa có lần chạy tải nào trong repo.

Dry-run, không mạng, an toàn:

```bash
npm run perf:load -- plan --scenario expected
npm run perf:cost -- --assumptions scripts/perf/cost-assumptions.json --fixture M --format md
```

`plan` in lịch VU và số request ước tính, không qua guard. `perf:cost` chỉ tính từ giả định có nhãn nguồn; giá chưa biết là `UNPRICED`, egress cached là `UNVERIFIED`.

`run` chỉ gửi GET và chỉ chạy khi guard đủ điều kiện: cờ `--i-confirm-isolated-environment`, host không nằm trong danh sách chặn (`*.supabase.co`, `*.vercel.app`, `NUXT_PUBLIC_SITE_URL`, `MEASURE_DENY_HOSTS`), `PERF_LOAD_ALLOW` đúng bằng hostname của `--base-url`, `PERF_LOAD_DB_REF` (20 ký tự) khác `PERF_PRODUCTION_DB_REF`, `NUXT_NONPROD_DB_REF` bằng `PERF_LOAD_DB_REF`, và nếu runner có `SUPABASE_URL`/`NUXT_PUBLIC_SUPABASE_URL` thì ref trong URL là `PERF_LOAD_DB_REF`; hostname được bỏ dấu chấm cuối và chữ hoa trước mọi so sánh. Cookie theo vai trò lấy từ `PERF_LOAD_COOKIE_<ROLE>`. Với `PERF_PRODUCTION_DB_REF` đặt đúng ref production, cấu hình hôm nay bị từ chối vì `NUXT_NONPROD_DB_REF` là ref production. Guard chỉ so giá trị người chạy đặt trong môi trường của runner, không thấy app đích dùng DB nào: app đích phải tự được khởi động với DB tách biệt. Chi tiết, giới hạn đã biết và lệnh tham khảo: [capacity-report](../changes/modular-monolith-ai-foundation/capacity-report.md).

## Risk-based V2 verification

Follow [Project Standards ZS-12 and V1–V8](../architecture/project-standards.md) and the [V2 master regression matrix](../changes/zeno-house-v2-optimization/regression-matrix.md). Run the affected scenario subset with deterministic fictional data; the matrix is a catalog, not proof of execution or a second task checklist. Record exact revision/environment, expected/actual, artifacts and blockers in the [verification record](../changes/zeno-house-v2-optimization/verification.md) or the owning domain change.

Run `npm run knowledge:check` for documentation changes; its checks cover OKF structure and index links only. Review local links outside indices separately. The CI workflow runs install, knowledge, lint, typecheck and `test:coverage`; its coverage include is only `server/services/billing/**`. Configured thresholds are not whole-project measured coverage.

Mocked service tests and static SQL assertions do not prove deployed RPCs, grants, RLS, workers, private Storage, browser/device behavior or backup recovery. Before shared-DB test writes verify QA scope, guard coverage, outbound test recipients and recovery prerequisites in the [risk register](../changes/zeno-house-v2-optimization/risk-register.md). Never infer cloud/restore pass from a green CI run.

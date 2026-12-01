---
type: Implementation Plan
title: "Local production write guard implementation plan"
status: draft
tags: [security, billing, deployment, implementation]
---

# Kế hoạch: local production write guard

Ngày: **30/11/2026**. Thiết kế: [design.md](./design.md). Đây là checklist triển khai duy nhất.
Mục 1–4 đã triển khai ở local; mục 5 (QA/cloud) còn chờ. Bằng chứng: [verification.md](./verification.md).

## Ước lượng

| Mục | Giờ công |
| --- | ---: |
| 1. Rà soát đường ghi | 1–2 |
| 2. Cấu hình và helper | 2–3 |
| 3. Gắn guard vào service | 3–4 |
| 4. Thông điệp lỗi và tài liệu local | 0,5–1 |
| 5. Xác minh (gồm tạo dữ liệu QA) | 2,5–3 |
| **Tổng** | **9–13** |

## 1. Rà soát đường ghi

- [x] **1.1** Liệt kê mọi service gọi `issue_period_invoices`, `issue_and_pay`,
  `reissue_invoice_with_audit`, các RPC `contract_checkout_*` có tạo hóa đơn, thao tác AI phát
  hành/phát hành lại và gửi/gửi lại email hóa đơn. Ghi danh sách vào verification.

## 2. Cấu hình và helper

- [x] **2.1 Test trước:** production cho qua; local/thiếu biến/giá trị lạ bị chặn; tòa trong allowlist
  cho qua; allowlist rỗng hoặc UUID sai không mở khóa.
- [x] **2.2** Thêm `deploymentEnv` và `nonprodWriteBuildingIds` vào `runtimeConfig` (server-only);
  helper `assertTenantFacingWriteAllowed` trả lỗi 403 `NONPROD_WRITE_BLOCKED`.

## 3. Gắn guard vào service

- [x] **3.1 Test trước** cho từng đường ở 1.1: bị chặn thì không gọi repository/RPC.
- [x] **3.2** Gọi guard trong service với building ID do server xác định.
- [x] **3.3** Test tĩnh: mọi call site của RPC trong phạm vi nằm sau guard.

## 4. Thông điệp lỗi và tài liệu local

- [x] **4.1** Ánh xạ `NONPROD_WRITE_BLOCKED` sang thông điệp tiếng Việt có dấu qua cơ chế lỗi hiện có.
- [x] **4.2** Cập nhật [local setup](../../development/local-setup.md): local dùng DB production, guard
  mặc định chặn, cách đặt allowlist tòa thử.

## 5. Xác minh

- [ ] **5.0 Tạo dữ liệu QA khi bắt đầu QA:** tạo tòa QA trên production qua UI/API hiện có (không
  migration seed): vài phòng, một hợp đồng có người đứng tên + ít nhất một roommate, tài khoản portal
  do người QA kiểm soát; không dùng dữ liệu cá nhân của người thuê thật; email người thuê trỏ về hộp
  thư của người QA hoặc tắt tự gửi email cho tòa này. Ghi building ID vào
  `NUXT_NONPROD_WRITE_BUILDING_IDS` của `.env` local. Tòa QA này dùng lại cho QA của tenant notifications.
- [ ] **5.1** Test hẹp, `npm run typecheck`, `npm test`, `npm run lint`, `npm run knowledge:check`.
- [ ] **5.2** Đặt `NUXT_DEPLOYMENT_ENV=production` trên Vercel Production; deploy và smoke production
  không đổi hành vi phát hành.
- [ ] **5.3** Chạy local: tòa QA phát hành được; tòa thật bị chặn; xác nhận bằng SQL không có hóa
  đơn hoặc dòng `invoice_email_deliveries` mới. Ghi SHA.

**Nghiệm thu:** app local không tạo được hóa đơn hoặc job gửi tới cư dân thật khi chưa chủ động
cấu hình; production không đổi hành vi. Đánh dấu hoàn tất chỉ sau 5.2–5.3.

# Modular Monolith AI foundation

Lập ngày 20/12/2026. Trạng thái: **thiết kế đã duyệt 20/12/2026; PR 01–08 đã merge vào `develop` ngày 23/12/2026 (#61–#68); chưa lên `main`, ba migration mới chưa được duyệt áp, cờ production giữ tắt; số đo tải `BLOCKED (DEC-08)`, chi phí thật `BLOCKED (DEC-09)`; rollout hiện NO-GO**.

Chuyển dần Zeno House sang modular monolith: giữ một app Nuxt/Nitro và một PostgreSQL, mỗi nghiệp vụ có
module sở hữu dữ liệu và một điểm vào công khai dùng chung cho UI, AI và worker. Pilot là Building
Intelligence (Dashboard, Building Detail, trợ lý chỉ đọc). Task đã có trong
[V2](../zeno-house-v2-optimization/implementation-plan.md) được theo dõi tại task gốc, không chép lại.

- [Brief kỹ thuật 2.1](./brief.md)
- [Thiết kế](./design.md)
- [Baseline MM-00](./baseline.md)
- [Kế hoạch triển khai PR 01–08](./implementation-plan.md)
- [Xác minh](./verification.md)
- [Báo cáo năng lực (mẫu, số BLOCKED)](./capacity-report.md)
- [Quyết định rollout (mẫu, hiện NO-GO)](./rollout-decision.md)

# Modular Monolith AI foundation

Lập ngày 20/12/2026. Trạng thái: **thiết kế đã duyệt 20/12/2026; PR 01 (MM-00), PR 04 (MM-01/04A), PR 02 (MM-02), PR 03 (MM-03), PR 05 (MM-04A/06) và PR 07 (MM-05A) đã xong cục bộ, chưa push; PR 08 (MM-07/08: công cụ tải, mô hình chi phí, mẫu báo cáo và quyết định rollout) đang làm, mọi số đo `BLOCKED (DEC-08)`; PR 06 (bố cục trợ lý) BLOCKED (DEC-11)**.

Chuyển dần Zeno House sang modular monolith: giữ một app Nuxt/Nitro và một PostgreSQL, mỗi nghiệp vụ có
module sở hữu dữ liệu và một điểm vào công khai dùng chung cho UI, AI và worker. Pilot là Building
Intelligence (Dashboard, Building Detail, trợ lý chỉ đọc). Task đã có trong
[V2](../zeno-house-v2-optimization/implementation-plan.md) được theo dõi tại task gốc, không chép lại.

- [Brief kỹ thuật 2.1](./brief.md)
- [Thiết kế](./design.md)
- [Baseline MM-00](./baseline.md)
- [Kế hoạch triển khai PR 01 và PR 04](./implementation-plan.md)
- [Xác minh](./verification.md)
- [Báo cáo năng lực (mẫu, số BLOCKED)](./capacity-report.md)
- [Quyết định rollout (mẫu, hiện NO-GO)](./rollout-decision.md)

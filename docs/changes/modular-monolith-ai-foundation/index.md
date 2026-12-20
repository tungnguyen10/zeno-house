# Modular Monolith AI foundation

Lập ngày 20/12/2026. Trạng thái: **thiết kế đã duyệt 20/12/2026; PR 01 (MM-00) đã xong trên nhánh `feat/mm-00-inventory`, chờ review/merge; PR 04 (MM-01/04A) đã xong cục bộ trên nhánh `feat/mm-04a-property` (chồng lên PR 01), chưa push**.

Chuyển dần Zeno House sang modular monolith: giữ một app Nuxt/Nitro và một PostgreSQL, mỗi nghiệp vụ có
module sở hữu dữ liệu và một điểm vào công khai dùng chung cho UI, AI và worker. Pilot là Building
Intelligence (Dashboard, Building Detail, trợ lý chỉ đọc). Task đã có trong
[V2](../zeno-house-v2-optimization/implementation-plan.md) được theo dõi tại task gốc, không chép lại.

- [Brief kỹ thuật 2.1](./brief.md)
- [Thiết kế](./design.md)
- [Baseline MM-00](./baseline.md)
- [Kế hoạch triển khai PR 01 và PR 04](./implementation-plan.md)
- [Xác minh](./verification.md)

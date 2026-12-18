# 📚 Mục lục Tài liệu Dự án H2MilkTea

Tài liệu kỹ thuật, báo cáo, sơ đồ và hướng dẫn vận hành được phân nhóm theo chức năng để dễ tìm kiếm. Nếu bạn muốn tìm **vị trí code trong `src/`**, xem trực tiếp [CODEBASE_MAP.md](../CODEBASE_MAP.md).

---

## 1. Tài liệu Cốt lõi (nằm ngay tại `docs/`)

| File | Mục đích |
|---|---|
| [erd.md](./erd.md) | Sơ đồ thực thể liên kết CSDL (ERD Mermaid) |
| [api-reference.md](./api-reference.md) | Danh mục các API Route và contract |
| [traceability.md](./traceability.md) | Ma trận truy vết yêu cầu (RTM) |
| [QA_MANUAL_TEST_RUNNER.html](./QA_MANUAL_TEST_RUNNER.html) | Giao diện Web HTML hỗ trợ chạy kiểm thử thủ công & Auto Test |
| [BAO_CAO_TEST_MANUAL_TOAN_DU_AN.md](./BAO_CAO_TEST_MANUAL_TOAN_DU_AN.md) | Kịch bản kiểm thử thủ công toàn dự án |
| [h2-qa-runner-ai-results.json](./h2-qa-runner-ai-results.json) | Dữ liệu kết quả QA Runner |

---

## 2. Cấu trúc các Thư mục con

| Thư mục | Nội dung |
|---|---|
| [`architecture/`](./architecture/) | Kiến trúc hệ thống (`ARCHITECTURE_DETAILED.md`, `DESIGN.md`, `PRODUCT.md`, `PROJECT_ANALYSIS.md`, `MULTI_TENANT_ARCHITECTURE.md`, serverless & sơ đồ tương tác HTML) |
| [`guides/`](./guides/) | Hướng dẫn cài đặt nhanh (`quick-start.md`), sử dụng (`user-guide.md`), ví dụ code (`CODE_EXAMPLES.md`), học 15 module và tài liệu từng tính năng |
| [`planning/`](./planning/) | Kế hoạch thiết kế tính năng & master plan (`H2MILKTEA_AGENT_MASTER_PLAN.md`, `customer-qr-order-plan.md`) |
| [`database/`](./database/) | Từ điển dữ liệu (`DATA_DICTIONARY.md`) |
| [`diagrams/`](./diagrams/) & [`diagrams-compact/`](./diagrams-compact/) | Sơ đồ hệ thống (Sequence, Activity, State, Use Case, ERD, BPMN) |
| [`agent/`](./agent/) | Nhật ký quyết định kiến trúc (`DECISIONS.md`), tiến độ các Phase (`PROGRESS.md`), rollback (`ROLLBACK.md`) và báo cáo benchmark AI |
| [`experiment/`](./experiment/) | Giao thức thử nghiệm & đo lường baseline (`baseline-protocol.md`) |
| [`thesis/`](./thesis/) | Báo cáo đối soát, phản biện và hướng dẫn bảo vệ Đồ án tốt nghiệp |
| [`report/`](./report/) | Tài nguyên và các chương báo cáo thực tập (`V4`) |
| [`stable/`](./stable/) | Báo cáo đánh giá rủi ro và nâng cấp cho nhánh ổn định `master` |
| [`notes/`](./notes/) | Ghi chú sửa lỗi, handoff và audit trung gian của các đợt phát triển trước |

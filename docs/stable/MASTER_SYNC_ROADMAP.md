# Lộ trình Đồng bộ Chọn lọc `exp/thesis-perfect` → `master` (Chuẩn Bảo vệ Hội đồng & Vận hành Quán thật)

> **Ngày lập:** 28/12/2026  
> **Điểm sao lưu `master` trước Wave 3:** `df3f9e3` (Tag & nhánh backup cục bộ: `backup/master-pre-wave3-20261228`)  
> **Nguyên tắc bất di bất dịch:**
> 1. Tuyệt đối **không merge thẳng** `exp/thesis-perfect` vào `master` (bảo toàn 100% lớp bảo vệ B0, HTTP 431, B1 ACID RPC và Wave 2 trên `master`).
> 2. Tách biệt môi trường hoàn toàn: chỉ kiểm thử trên DB Staging (`qhvgvoisewsssoouuinq`), không chạy migration demo hay script reset lên Production của quán.
> 3. Mỗi Wave làm trên nhánh trung gian từ `master`, có Spec rõ phạm vi + Out-of-scope, đạt đủ cổng DoD và báo cáo triển khai/rollback trong `docs/stable/`.

---

## Tổng quan 3 Đợt Chuyển giao + 1 Cổng Chốt

| Đợt | Nhánh trung gian | Trọng tâm | Ảnh hưởng DB | Trạng thái & Điểm sao lưu |
|---|---|---|---|---|
| **Wave 3** | `feat/wave3-core-stability-strict-build` | **Chốt Lõi Nghiệp vụ, Xóa Mock Data & Sạch Lỗi Build** | **0 migration DB** (Zero-downtime) | **HOÀN TẤT** — Merge `8f8f25f`, Tag `backup/master-pre-wave3-20261228` (`df3f9e3`), `412/412` test, strict build PASS. |
| **Wave 4** | `feat/wave4-ux-mobile-polish` | **Trải nghiệm Thực chiến UX, Mobile & Điều hướng** | **0 migration DB** | **HOÀN TẤT** — Merge `9186f35`, Tag `backup/master-pre-wave4-20261228` (`8f8f25f`), `425/425` test, strict build PASS. |
| **Wave 5 + Pre-Defense Gate** | `feat/wave5-ai-hardening-and-defense-gate` | **Trợ lý AI 2 tầng chuẩn hóa, Anti-Hallucination, ACK, Voice & Đối chiếu 1-1 Hội đồng** | **0 migration DB** (giữ nguyên 15 bảng CSDL, không đưa `module_flags` / `interactive_floor_plan`) | **SẴN SÀNG MERGE** — Tag `backup/master-pre-wave5-20261228` (`9186f35`), `468/468` test, `eval:ai` `47/55` (`85.5%`), `eval:adversarial` `39/39`, `eval:latency` p50 `1.6ms`, strict build PASS (`69/69` trang). |

---

## Ngoài phạm vi (Tuyệt đối không đưa sang `master`)
- Migration xóa/nạp dữ liệu demo (`202612100003_phase3_clean_demo_data_and_bom.sql`, `seed-internship-complete.mjs`).
- Icon/Manifest màu đỏ riêng của bản đồ án (`h2milktea-doan.vercel.app`).
- Không di chuyển cấu trúc thư mục hàng loạt `src/components/*` lẫn vào Wave nghiệp vụ để giữ diff sạch và dễ rollback.

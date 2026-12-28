# Lộ trình Đồng bộ Chọn lọc `exp/thesis-perfect` → `master` (Chuẩn Bảo vệ Hội đồng & Vận hành Quán thật)

> **Ngày lập:** 28/12/2026  
> **Điểm sao lưu `master` trước Wave 3:** `df3f9e3` (Tag & nhánh backup cục bộ: `backup/master-pre-wave3-20261228`)  
> **Nguyên tắc bất di bất dịch:**
> 1. Tuyệt đối **không merge thẳng** `exp/thesis-perfect` vào `master` (bảo toàn 100% lớp bảo vệ B0, HTTP 431, B1 ACID RPC và Wave 2 trên `master`).
> 2. Tách biệt môi trường hoàn toàn: chỉ kiểm thử trên DB Staging (`qhvgvoisewsssoouuinq`), không chạy migration demo hay script reset lên Production của quán.
> 3. Mỗi Wave làm trên nhánh trung gian từ `master`, có Spec rõ phạm vi + Out-of-scope, đạt đủ cổng DoD và báo cáo triển khai/rollback trong `docs/stable/`.

---

## Tổng quan 3 Đợt Chuyển giao + 1 Cổng Chốt

| Đợt | Nhánh trung gian | Trọng tâm | Ảnh hưởng DB | Mục tiêu Hội đồng & Quán thật |
|---|---|---|---|---|
| **Wave 3** | `feat/wave3-core-stability-strict-build` | **Chốt Lõi Nghiệp vụ, Xóa Mock Data & Sạch Lỗi Build** | **0 migration DB** (Zero-downtime) | Sạch 100% lỗi lõi P0/P1 (BOM/Kho thống nhất, hủy hóa đơn hoàn kho, xóa mock data Dự báo kho, SePay thực thu, Upload Supabase, RBAC POS, timeout Realtime) + **0 lỗi TypeScript** & bật strict build. |
| **Wave 4** | `feat/wave4-ux-mobile-polish` | **Trải nghiệm Thực chiến UX, Mobile & Điều hướng** | **0 migration DB** | RouteProgress + `%` tức thì, Toast chống treo Mobile, Chuông thông báo Light/Dark, Sidebar thu gọn bấm/ghim + Hover Card `350ms`, MobileBottomNav, `/profile` tối giản, Dashboard ca làm việc. |
| **Wave 5** | `feat/wave5-ai-hardening-and-optional-modules` | **Trợ lý AI 2 tầng chuẩn hóa & Mở rộng chọn lọc** | **0 hoặc có chọn lọc** (hỏi duyệt riêng nếu đổi số bảng CSDL) | AI chống bịa món (ACK, đồng bộ giỏ thật, cô lập lịch sử chat, ERP tools, `eval:ai` 55/55 + `eval:adversarial`). Sơ đồ bàn / Module Flags chỉ đưa sang sau khi đối chiếu khớp con số 15 bảng của Báo cáo. |
| **Pre-Defense Gate** | Báo cáo tổng kết trong `docs/stable/` | **Đối chiếu 1-1 Báo cáo ↔ `master` & Diễn tập Demo** | Không đổi | Chốt ma trận đối chiếu số bảng/API/test, diễn tập luồng Demo 5 phút trên Staging và xuất bằng chứng kiểm thử. |

---

## Ngoài phạm vi (Tuyệt đối không đưa sang `master`)
- Migration xóa/nạp dữ liệu demo (`202612100003_phase3_clean_demo_data_and_bom.sql`, `seed-internship-complete.mjs`).
- Icon/Manifest màu đỏ riêng của bản đồ án (`h2milktea-doan.vercel.app`).
- Không di chuyển cấu trúc thư mục hàng loạt `src/components/*` lẫn vào Wave nghiệp vụ để giữ diff sạch và dễ rollback.

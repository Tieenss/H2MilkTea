# Spec: Wave 4 — Nâng cấp Trải nghiệm UX, Mobile & Điều hướng trên `master`

> **Nhánh làm việc:** `feat/wave4-ux-mobile-polish` (tách từ `master` tại `8f8f25f`)  
> **Điểm sao lưu `master`:** Tag `backup/master-pre-wave4-20261228` (`8f8f25f`)  
> **Tác động Database Production:** **Không có (0 migration SQL — Zero-downtime)**

---

## 1. Mục tiêu
Trích chọn lọc toàn bộ các cải tiến UX, Mobile và điều hướng đã được kiểm chứng thực tế trên `exp/thesis-perfect` sang `master` để quán vận hành mượt mà trên cả máy tính lẫn điện thoại, đồng thời tạo trải nghiệm ấn tượng khi demo trực tiếp trước Hội đồng.

## 2. Phạm vi triển khai (In-Scope)
1. **Phản hồi chuyển trang tức thì (`0ms`) & Skeleton:**
   - `src/lib/navigation-progress.ts`, `src/components/ui/route-progress.tsx` (thanh tiến trình + thẻ nổi vòng tròn `%` + tên chức năng), `src/app/(dashboard)/loading.tsx`, gắn toàn cục tại `src/app/layout.tsx`.
2. **Hệ thống Popup & Thông báo đồng bộ (Sửa triệt để lỗi treo trên Mobile):**
   - `src/lib/popup-ux.ts` & `src/components/ToastProvider.tsx`: đồng bộ `sonner` + `react-hot-toast` theo Light/Dark Mode, `top-right` desktop / `top-center` mobile, bộ đếm tự đóng dự phòng chống kẹt `mouseenter` cảm ứng.
   - `src/app/(dashboard)/pos/hooks/usePOS.ts`: bỏ `position: "bottom-left"` và bỏ toast thừa `"Khởi tạo POS thành công!"`.
   - `src/components/GlobalPosSyncProvider.tsx`: chuẩn hóa card toast realtime theo Light/Dark Mode & màu theme.
   - `src/components/ui/header.tsx`: nâng cấp dropdown Chuông thông báo (Light/Dark Mode, tab lọc *Tất cả / Chưa đọc*, tách nút xóa).
3. **Sidebar thu gọn dùng mượt & Hover Card chuyên nghiệp:**
   - `src/components/ui/sidebar.tsx`: click-to-pin flyout khi thu gọn, cầu nối hover vô hình, độ trễ `350ms` khi mở rộng / `120ms` khi thu gọn, thẻ Sáng/Tối có mũi tên trỏ mục, đóng khi `Esc` / cuộn / bấm ra ngoài.
4. **Tối ưu Mobile & Trang chính:**
   - `src/components/MobileViewportGuard.tsx` (chống pinch/double-tap zoom ngoài ý muốn trên iOS/mobile) & `src/components/ui/mobile-bottom-nav.tsx` (thanh điều hướng đáy 5 nút có badge POS/Bếp/Đơn hàng live) gắn trong `src/app/(dashboard)/layout.tsx`.
   - `src/app/(dashboard)/profile/page.tsx`: giao diện tối giản 1 cột 2 tab (*Tài khoản cá nhân* / *Hồ sơ cửa hàng*), bỏ thẻ AI Slop lặp dữ liệu.
   - `src/app/(dashboard)/dashboard/page.tsx`: giao diện tổng quan ca làm việc (bàn đang phục vụ, truy cập nhanh ghim sao, ẩn doanh thu với vai trò không có quyền).

## 3. Ngoài phạm vi (Out-of-Scope)
- Không đổi cấu trúc thư mục `src/components/*` của `master`.
- Không thay đổi schema DB, không đưa `QABugReporter`, Sơ đồ bàn hay Module Flags (dành cho Wave 5).

## 4. Tiêu chí nghiệm thu (DoD)
- `npx tsc --noEmit` → **0 lỗi**.
- `npm test` → **100% pass** (thêm `route-progress.test.ts` và `popup-ux.test.ts`).
- `npm run verify` & `npm run build` (strict TS) → **sạch lỗi**.
- Báo cáo triển khai & rollback lưu tại `docs/stable/bao-cao-tien-do-lan-4.md`.

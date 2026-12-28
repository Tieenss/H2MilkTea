# Báo cáo Tiến độ & Quản lý Rủi ro — Đợt 4 (Wave 4: Nâng cấp UX, Mobile & Điều hướng trên `master`)

> **Ngày lập:** 28/12/2026  
> **Hệ thống:** H2MilkTea POS & Đặt món QR (`https://h2milktea.vercel.app`)  
> **Nhánh trung gian:** `feat/wave4-ux-mobile-polish` (tách từ `master` tại `8f8f25f`)  
> **Điểm sao lưu `master`:** Tag `backup/master-pre-wave4-20261228` (`8f8f25f`)  
> **Thay đổi Database Production:** **Không có (0 migration SQL — Zero-downtime)**

---

## 1. Mục tiêu & Giá trị Thực tế cho Quán H2MilkTea

Đợt 4 đưa toàn bộ các cải tiến trải nghiệm người dùng, thao tác di động và điều hướng đã kiểm chứng thực tế từ `exp/thesis-perfect` sang `master` (giữ nguyên cấu trúc phẳng `src/components/` của `master`, không gây xáo trộn hệ thống):

1. **Phản hồi chuyển trang tức thì (`0ms`) & Skeleton:**
   - Thay thế thanh `RouteProgress` cũ (chỉ nháy `1px` sau khi đã chuyển trang xong) bằng hệ thống bắt click nội bộ tức thì (`0ms`) gồm thanh tiến trình màu theme ở mép trên + thẻ nổi gọn vòng tròn SVG `%` kèm tên chức năng đang mở (`src/components/ui/route-progress.tsx`), kết hợp màn hình chờ `src/app/(dashboard)/loading.tsx`.
2. **Chuẩn hóa Popup & Sửa dứt điểm lỗi treo Toast trên điện thoại:**
   - Đồng bộ `sonner` + `react-hot-toast` theo Light/Dark Mode (`top-right` máy tính, `top-center` điện thoại), bổ sung bộ đếm tự đóng dự phòng chống kẹt `mouseenter` cảm ứng (`src/lib/popup-ux.ts`, `src/components/ToastProvider.tsx`).
   - Gỡ `position: "bottom-left"` và bỏ thông báo thừa *"Khởi tạo POS thành công!"* trong `usePOS.ts`; chuẩn hóa card thông báo realtime trong `GlobalPosSyncProvider.tsx`.
   - Nâng cấp popup Chuông thông báo trong `header.tsx` (Light/Dark Mode, 2 tab lọc *Tất cả / Chưa đọc*, tách riêng nút xóa).
3. **Sidebar thu gọn dùng mượt & Hover Card chuyên nghiệp:**
   - Hỗ trợ **click-to-pin** mở menu flyout khi Sidebar thu gọn, cầu nối hover vô hình chống hụt chuột, độ trễ có chủ đích `350ms` khi mở rộng (`120ms` khi thu gọn), thẻ Sáng/Tối có mũi tên trỏ mục và tự đóng khi `Esc` / cuộn / bấm ra ngoài.
4. **Trải nghiệm Mobile, Hồ sơ tối giản & Dashboard tổng quan ca làm việc:**
   - Gắn `MobileBottomNav` (5 nút nhanh kèm badge live POS/Bếp/Đơn hàng) và `MobileViewportGuard` (chống pinch-zoom/double-tap zoom ngoài ý muốn trên iOS/mobile).
   - Tối giản trang `/profile` sang 1 cột 2 tab (*Tài khoản cá nhân* / *Hồ sơ cửa hàng*), loại bỏ các thẻ lặp dữ liệu.
   - Nâng cấp `/dashboard` thành màn hình tổng quan ca làm việc (bàn đang phục vụ, truy cập nhanh ghim sao, ẩn doanh thu với vai trò không có quyền, bổ sung `todayRevenue` thực thu trong `TodayOrdersContext.tsx` và dọn cache bàn khi đăng xuất).

---

## 2. Phạm vi Tệp Thay đổi

| Nhóm | Tệp |
|---|---|
| **Chuyển trang & Skeleton** | `src/lib/navigation-progress.ts` *(mới)*, `src/components/ui/route-progress.tsx`, `src/app/(dashboard)/loading.tsx` *(mới)*, `src/app/layout.tsx`, `src/app/globals.css` |
| **Popup, Toast & Header** | `src/lib/popup-ux.ts` *(mới)*, `src/components/ToastProvider.tsx`, `src/components/GlobalPosSyncProvider.tsx`, `src/app/(dashboard)/pos/hooks/usePOS.ts`, `src/components/ui/header.tsx` |
| **Sidebar & Mobile** | `src/components/ui/sidebar.tsx`, `src/components/ui/mobile-bottom-nav.tsx` *(mới)*, `src/components/MobileViewportGuard.tsx` *(mới)*, `src/app/(dashboard)/layout.tsx` |
| **Dashboard & Profile** | `src/context/TodayOrdersContext.tsx`, `src/app/(dashboard)/dashboard/page.tsx`, `src/app/(dashboard)/profile/page.tsx`, `src/utils/authUtils.ts` |
| **Kiểm thử & Tài liệu** | `tests/unit/route-progress.test.ts` *(mới)*, `tests/unit/popup-ux.test.ts` *(mới)*, `docs/stable/specs/wave4-ux-mobile-polish.md`, `docs/stable/bao-cao-tien-do-lan-4.md` |

---

## 3. Kết quả Kiểm thử Tự động & Build (Chạy trực tiếp trên `feat/wave4-ux-mobile-polish`)

| Cổng kiểm tra | Kết quả |
|---|---|
| `node scripts/check-env.mjs` | **PASS** (Staging `qhvgvoisewsssoouuinq`) |
| `npx tsc --noEmit` | **PASS (`0` lỗi)** |
| `npm run verify` | **PASS (`384` tệp sạch lỗi)** |
| `npm test` | **PASS (`57/57` tệp, `425/425` test)** |
| `npm run build` (strict TypeScript) | **PASS (`69/69` trang, `/profile` giảm từ `15.1 kB` → `12 kB`)** |

---

## 4. Kế hoạch Triển khai & Rollback

- **Triển khai (Zero-Downtime):** Merge `--no-ff` `feat/wave4-ux-mobile-polish` vào `master` và push lên `origin/master`. Không cần chạy migration SQL.
- **Rollback tức thì:** Promote lại deployment Wave 3 (`8f8f25f`) trên Vercel Dashboard hoặc quay về tag `backup/master-pre-wave4-20261228` (`8f8f25f`).

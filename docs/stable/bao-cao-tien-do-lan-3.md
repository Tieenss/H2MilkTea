# Báo cáo Tiến độ & Quản lý Rủi ro — Đợt 3 (Wave 3: Chốt Lõi Nghiệp vụ & Bật Strict Build trên `master`)

> **Ngày lập:** 28/12/2026  
> **Hệ thống:** H2MilkTea POS & Đặt món QR (`https://h2milktea.vercel.app`)  
> **Nhánh trung gian:** `feat/wave3-core-stability-strict-build` (tách từ `master` tại `df3f9e3`)  
> **Điểm sao lưu `master`:** Tag & nhánh `backup/master-pre-wave3-20261228` (`df3f9e3`)  
> **Thay đổi Database Production:** **Không có (0 migration SQL — Zero-downtime)**

---

## 1. Mục tiêu & Giá trị Thực tế cho Quán H2MilkTea + Bảo vệ Hội đồng

Đợt 3 tập trung **vá triệt để các lỗi lõi P0/P1 còn tồn đọng trên `master`** (theo [risk-report.md](file:///d:/Documents/H2MilkTea/docs/stable/risk-report.md)), đảm bảo số liệu nghiệp vụ nhất quán 100%, không còn số liệu giả hardcode và bật kiểm tra TypeScript chặt chẽ khi build trước khi bước sang Đợt 4 (UX/Mobile):

1. **Thống nhất 1 nguồn công thức tồn kho BOM & Hoàn kho khi hủy hóa đơn (`R-03`, `R-04`):**
   - *Vấn đề cũ:* Màn hình Kho (`useMaterialInventory`) và BOM (`useProductMaterialInventory`) không lọc bỏ hóa đơn `'Đã hủy'`; Trợ lý AI (`erpTools.getInventoryAndLowStock`) chỉ đọc `NHAPXUATKHO` mà không trừ tiêu hao BOM và không lọc `TrangThai === 'Hoàn thành'` → báo tồn kho lệch nhau.
   - *Cải tiến:* Đưa vào hàm chuẩn hóa duy nhất `computeUnifiedMaterialStock` (`src/lib/inventory/stockValuation.ts`) với công thức `Nhập(Hoàn thành) - Xuất(Hoàn thành) - BOM(HOADON khác 'Đã hủy')`, áp dụng đồng bộ cho cả UI Kho, BOM và Trợ lý AI.
2. **Xóa 100% số liệu giả hardcode trong Dự báo kho (`R-10`):**
   - *Vấn đề cũ:* `SeasonalAnalysis.tsx` hardcode hoàn toàn số liệu mùa xuân/hè/thu/đông và thứ 2–Chủ nhật (`// Mock seasonal data`).
   - *Cải tiến:* Tính toán thực tế từ `ForecastData[]` (`computeSeasonalAndWeekdayStats`), hiển thị trạng thái trống minh bạch nếu chưa đủ dữ liệu lịch sử gắn ngày.
3. **Tăng độ bền API Realtime, SePay, RBAC POS, Upload ảnh & Phân trang Hóa đơn (`R-06`, `R-07`, `R-08`, `R-09`):**
   - **Realtime Broadcast Timeout:** Thay toàn bộ lời gọi `channel.subscribe` không có timeout trong `pos/orders/decision`, `orders`, `orders/cancel`, `kitchen/update-order` bằng `broadcastWithTimeout` (chống treo API khi mạng chập chờn).
   - **Feature Flag key:** Sửa khóa đọc sai `'h2_system_features_config'` → `'system_features_config'` trong `pos/orders/decision/route.ts`.
   - **Siết RBAC POS (giữ nguyên B0):** Bổ sung hành động `'pos:operate'` vào bảng quyền duy nhất `ROLE_PERMISSION_MATRIX` (đồng bộ cờ `canOperatePos` phía client) và áp dụng chặn 403 đối với vai trò Bếp/Thủ kho trên `pos/cart-draft` và `pos/transfer-table`.
   - **SePay thực thu & chống chuyển khoản thiếu:** Tính `expectedNetTotal` theo `"Tạm tính"` / `"Tổng tiền"` + `"VAT"` - `"Giảm giá"`, từ chối HTTP 400 nếu số tiền nhận nhỏ hơn thực thu, đồng thời broadcast đồng bộ lên cả `h2:global-pos-sync` và `pos-all-cart-drafts-global`.
   - **Upload ảnh ổn định:** Thêm `POST /api/upload` (Supabase Storage có xác thực nhân viên, kiểm tra MIME `jpg/png/webp/gif/avif`, giới hạn 5MB) thay cho preset Cloudinary cũ bị lỗi.
   - **Phân trang `/orders`:** Thêm phân trang null-safe `25/50/100` dòng trên `InvoiceDataTable.tsx`.
4. **Dọn sạch 65+ lỗi TypeScript ẩn, bật Strict Build & phát hiện vá 4 lỗi runtime thật:**
   - Bật `typescript: { ignoreBuildErrors: false }` trong `next.config.ts` và xử lý sạch **100% lỗi `npx tsc --noEmit` (`0` lỗi)**.
   - Quá trình rà soát strict TypeScript đã phát hiện và sửa thêm **4 lỗi runtime ẩn** trên `master`:
     1. Nút Sửa/Xóa ở `inventory/stocktake/page.tsx` truyền sai tên props (`onEditStocktake`/`isAdmin` thay vì `onEdit`/`canEdit`).
     2. Nút Xóa ở chế độ danh sách `tables/page.tsx` truyền chuỗi `table.IDBAN` thay vì object `table`.
     3. Truy vấn Supabase trong `api/ai/chat/route.ts` thiếu dấu ngoặc kép quanh cột tiếng Việt (`"Tên sản phẩm"`, `"Tên bàn"`), và `getAuthenticatedStaff` thiếu thuộc tính `username`/`name` cấp trên cho `ai/chat`, `backup/restore`, `db/manage`.
     4. `notifications/page.tsx` so sánh sai tên chế độ in (`'direct_local'`/`'remote_queue'` thay vì `'local_bridge'`/`'remote_relay'`).

---

## 2. Phạm vi Tệp Thay đổi Chính

| Nhóm | Tệp | Mục đích |
|---|---|---|
| **Tồn kho & BOM** | `src/lib/inventory/stockValuation.ts` *(mới)*, `useMaterialInventory.ts`, `useProductMaterialInventory.ts`, `src/lib/ai/erpTools.ts` | Thống nhất công thức tồn kho BOM & lọc hóa đơn `'Đã hủy'` cho cả UI và AI. |
| **Dự báo kho** | `src/app/(dashboard)/inventory/forecast/components/SeasonalAnalysis.tsx` | Xóa 100% mock data, tính phân tích mùa & thứ trong tuần từ `ForecastData[]`. |
| **RBAC & Realtime** | `src/lib/security/rolePermissions.ts`, `clientRoleUtils.ts`, `api/pos/cart-draft/route.ts`, `api/pos/transfer-table/route.ts`, `api/pos/orders/decision/route.ts`, `api/orders/route.ts`, `api/orders/cancel/route.ts`, `pages/api/kitchen/update-order.ts` | Bổ sung `'pos:operate'` + `canOperatePos`, sửa key `system_features_config`, áp dụng `broadcastWithTimeout`. |
| **SePay, Upload & Đơn hàng** | `src/pages/api/payment/sepay-webhook.ts`, `src/app/api/upload/route.ts` *(mới)*, `src/config/config.ts`, `src/utils/authUtils.ts`, `InvoiceDataTable.tsx` | Đối soát thực thu SePay, upload ảnh Supabase Storage, phân trang `/orders`. |
| **Strict TypeScript & Sửa lỗi ẩn** | `next.config.ts`, `eslint.config.mjs`, `src/lib/supabase/server.ts`, `api/ai/chat/route.ts`, `stocktake/page.tsx`, `tables/page.tsx`, `notifications/page.tsx`, `receipt-settings/page.tsx`, `employeeRepository.ts`, `usePOS.ts`, `useForecast.ts`, `useSuppliers.ts`... | Dọn sạch 0 lỗi `tsc --noEmit`, bật `ignoreBuildErrors: false`, vá 4 lỗi runtime ẩn. |
| **Kiểm thử & Tài liệu** | `tests/unit/wave3-core-stability.test.ts` *(mới)*, cập nhật `b0-ui-roles-and-directory.test.ts`, `b1-pos-rpc-and-orders.test.ts`, `cart-draft-api.test.ts`, `transfer-table-api.test.ts`, `sepay-webhook.test.ts`, `docs/stable/MASTER_SYNC_ROADMAP.md`, `docs/stable/specs/wave3-core-stability.md` | Bao phủ kiểm thử tự động & tài liệu hóa lộ trình. |

---

## 3. Kết quả Kiểm thử Tự động & Build (Chạy trực tiếp trên `feat/wave3-core-stability-strict-build`)

| Cổng kiểm tra | Kết quả | Ghi chú |
|---|---|---|
| Kiểm tra an toàn môi trường (`scripts/check-env.mjs`) | **PASS** | DB Staging `qhvgvoisewsssoouuinq` (tách biệt Production). |
| Kiểm tra toàn vẹn mã nguồn (`npm run verify`) | **PASS** | Quét 379 tệp, 0 lỗi React Hooks / `.toFixed()`. |
| Kiểm tra TypeScript chặt chẽ (`npx tsc --noEmit`) | **PASS (`0` lỗi)** | Giảm từ 65+ lỗi ẩn xuống `0` lỗi trên toàn dự án. |
| Unit & Integration Test (`npm test`) | **PASS (`55/55` tệp, `412/412` test)** | Bao gồm `wave3-core-stability.test.ts`, toàn bộ test B0, B1, Wave 2. |
| Production Build (`npm run build` với strict TS) | **PASS (`69/69` trang)** | `Checking validity of types` đạt sạch lỗi. |
| Kiểm thử hồi quy AI (`npm run eval:ai`) | **PASS (exit `0`)** | Không ảnh hưởng pipeline AI hiện có. |
| ESLint (`npm run lint`) | **0 lỗi ở các tệp Wave 3** | Còn 19 lỗi legacy có sẵn ở các bảng cũ ngoài phạm vi Wave 3 (`useState` trong cell TanStack Table, `require()` ở `jsonFileManager.ts`). |

---

## 4. Kế hoạch Triển khai & Rollback

### Triển khai lên `master` (Chỉ thực hiện sau khi chủ dự án duyệt)
1. Merge nhánh `feat/wave3-core-stability-strict-build` vào `master` bằng `--no-ff` để giữ lịch sử gọn.
2. Push lên `origin/master` → Vercel tự động build (với strict TypeScript) & deploy lên `https://h2milktea.vercel.app`.
3. **Không cần chạy migration SQL trên Production DB** (zero-downtime).
4. Smoke test nhanh 5 phút trên bản live:
   - Mở `/orders` kiểm tra phân trang 25/50/100 dòng.
   - Mở `/inventory/forecast` xác nhận tab phân tích theo mùa không còn số liệu giả.
   - Mở `/menu/nguyenlieu` và hỏi Trợ lý AI tồn kho xác nhận số liệu nhất quán.
   - Thử tải 1 ảnh `.webp`/`.png` ở Sản phẩm hoặc Hồ sơ xác nhận upload thành công qua `/api/upload`.

### Rollback tức thì (Nếu phát hiện bất thường)
- **Database:** Không cần rollback (0 migration).
- **Vercel:** Vào **Vercel Dashboard → Deployments → Promote to Production** bản `df3f9e3` (Đợt 2).
- **Git:** Quay lại nguyên trạng điểm sao lưu `backup/master-pre-wave3-20261228` (`df3f9e3`) hoặc chạy `git revert -m 1 <merge-commit>` trên `master`.

---

## 5. Bước tiếp theo theo Lộ trình
- **Wave 4 (`feat/wave4-ux-mobile-polish`, 0 migration DB):** Trích giao diện UX/Mobile đã hoàn thiện từ `exp/thesis-perfect` (RouteProgress + `%`, Toast chống treo mobile, Chuông thông báo, Sidebar thu gọn bấm/ghim + Hover Card `350ms`, MobileBottomNav, `/profile` tối giản, Dashboard ca làm việc).
- **Wave 5:** AI 2 tầng chuẩn hóa & đối chiếu 1-1 số liệu Báo cáo ↔ `master` trước ngày bảo vệ.

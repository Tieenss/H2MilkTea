# Spec: Wave 3 — Chốt Lõi Nghiệp vụ, Xóa Mock Data & Bật Strict Build trên `master`

> **Nhánh làm việc:** `feat/wave3-core-stability-strict-build` (tách từ `master` tại `df3f9e3`)  
> **Backup điểm quay lui:** Tag & nhánh `backup/master-pre-wave3-20261228` (`df3f9e3`)  
> **Tác động Database Production:** **Không có (0 migration SQL — Zero-downtime)**

---

## 1. Mục tiêu
Khắc phục triệt để các lỗi lõi P0/P1 còn tồn đọng trên `master` (theo `docs/stable/risk-report.md` và đối chiếu báo cáo) để nhánh `master` vừa an toàn vận hành quán thực tế, vừa vững chắc khi Hội đồng kiểm tra mã nguồn và demo trực tiếp.

## 2. Phạm vi triển khai (In-Scope)
1. **Thống nhất nguồn tính tồn kho BOM & Hoàn kho khi hủy hóa đơn (`R-03`, `R-04`):**
   - Port helper dùng chung `src/lib/inventory/stockValuation.ts` (`computeUnifiedMaterialStock`).
   - Cập nhật `useMaterialInventory.ts`, `useProductMaterialInventory.ts` (lọc bỏ hóa đơn `'Đã hủy'`) và `src/lib/ai/erpTools.ts` (`getInventoryAndLowStock` lọc `TrangThai === 'Hoàn thành'` và trừ tiêu hao BOM theo hóa đơn hợp lệ).
2. **Xóa toàn bộ số liệu giả trong Dự báo kho (`R-10`):**
   - Viết lại `src/app/(dashboard)/inventory/forecast/components/SeasonalAnalysis.tsx` tính toán thực tế từ `data: ForecastData[]` (phân nhóm theo mùa và thứ trong tuần từ `NgayDuBao`, hiển thị trạng thái trống minh bạch nếu chưa có dữ liệu lịch sử).
3. **Chốt lỗi vận hành POS, Đơn hàng, SePay, Upload & Realtime (`R-06`, `R-07`, `R-08`):**
   - **Realtime Broadcast Timeout (`R-07`):** Tạo helper `src/lib/supabase/realtimeBroadcast.ts` có timeout `1500ms` (xử lý `SUBSCRIBED` / `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED`) áp dụng cho `pos/orders/decision`, `orders`, `orders/cancel`, và `pages/api/kitchen/update-order`.
   - **Feature Flag key (`R-08`):** Sửa key `'h2_system_features_config'` → `'system_features_config'` trong `src/app/api/pos/orders/decision/route.ts`.
   - **RBAC POS bổ sung (`R-06`):** Áp dụng kiểm tra `canOperatePos` cho `src/app/api/pos/cart-draft/route.ts` và `src/app/api/pos/transfer-table/route.ts` (giữ nguyên toàn bộ B0/B1 RPC hiện có của `master`).
   - **SePay thực thu & chống thanh toán thiếu:** Cập nhật `src/pages/api/payment/sepay-webhook.ts` tính `expectedNetTotal` an toàn theo cột `"Tạm tính"` / `"Tổng tiền"` + `"VAT"` - `"Giảm giá"`, xác minh số tiền chuyển khoản đủ mới chốt đơn, đồng thời đồng bộ broadcast về đúng kênh `h2:global-pos-sync` + `pos-all-cart-drafts-global`.
   - **Upload ảnh ổn định:** Port `POST /api/upload` (Supabase Storage có xác thực, hỗ trợ `jpg/png/webp/gif/avif`, tối đa 5MB) thay cho preset Cloudinary cũ bị lỗi trong `authUtils.ts` & `config.ts`.
   - **Phân trang `/orders`:** Port phân trang null-safe cho `InvoiceDataTable.tsx`.
4. **Dọn sạch 100% lỗi TypeScript ẩn và bật Strict Build (`R-10`):**
   - Xử lý sạch toàn bộ lỗi `npx tsc --noEmit` trong `src/` và `tests/`.
   - Bật lại kiểm tra TypeScript chặt chẽ trong `next.config.ts` (`typescript: { ignoreBuildErrors: false }`).

## 3. Ngoài phạm vi (Out-of-Scope của Wave 3)
- Không thay đổi schema/migration DB trên Production.
- Không đưa UX/Mobile redesign (Wave 4), Sơ đồ bàn / AI Wave 5, hay tái cấu trúc thư mục `src/components/*` vào Wave 3.
- Không sửa trực tiếp hay push lên nhánh `master` trước khi người dùng nghiệm thu.

## 4. Tiêu chí nghiệm thu (DoD)
- `npx tsc --noEmit` → **0 lỗi**.
- `npm test` → **100% pass** (bao gồm unit test mới cho BOM/Kho thống nhất, `SeasonalAnalysis`, Broadcast timeout, `/api/upload`, RBAC POS và SePay).
- `npm run verify` & `npm run lint` & `npm run build` (với strict TypeScript) → **sạch lỗi**.
- Báo cáo triển khai & rollback lưu tại `docs/stable/bao-cao-tien-do-lan-3.md`.

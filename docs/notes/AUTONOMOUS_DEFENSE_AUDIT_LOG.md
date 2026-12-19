# Báo Cáo Kiểm Toán Tự Chủ Trước Bảo Vệ — H2MilkTea Defense Readiness Audit

- **Ngày thực hiện:** `19/12/2026`
- **Nhánh làm việc cô lập:** `fix/defense-readiness-audit` (tách từ `refactor/codebase-structure`, không chạm `master`, không `git push` tự động)
- **Môi trường kiểm chứng an toàn:** Supabase thí nghiệm Ref `qhvgvoisewsssoouuinq` (xác nhận qua `npm run check-env`, tách biệt hoàn toàn với Production `yeblrlzyellcawfleeox` / `uhnrkyzicqhozwlimvew`)
- **Webapp Live đã kiểm thử:** `https://h2milktea-doan.vercel.app` (kiểm thử trực tiếp trên 3 viewport: `1280×800`, `1015×768`, `390×844`)

---

## 1. Kết Quả Kiểm Chứng Sau Hoàn Tất (Final Gate)

| Công cụ / Cửa kiểm chứng | Kết quả cuối cùng | Ghi chú |
|---|---|---|
| `npm run check-env` | **PASS** | Ref `qhvgvoisewsssoouuinq` hợp lệ, không trỏ DB Production |
| `npm run verify` | **PASS** | Quét sạch **384 file** TypeScript/React (0 bare hooks, 0 `.toFixed()` lỗi) |
| `npx tsc --noEmit` | **PASS** | Exit code `0` (0 lỗi TypeScript) |
| `npm test` (Vitest) | **PASS — 58 tệp / 479 ca (100%)** | Tăng +1 tệp / +11 ca hồi quy mới (`tests/unit/defense-audit-regression.test.ts`) |
| `npm run eval:adversarial` | **PASS — 39/39 ca (100%)** | Chống Prompt Injection, Anti-Hallucination (`TC-B05`), RBAC AI |
| `npm run eval:ai` | **PASS ngưỡng — 47/55 ca (85.5% ≥ 80%)** | Tăng từ 83.6% → 85.5% sau sửa `tsnt`; 8 ca còn lại là hành vi từ chối an toàn các món không tồn tại trong `DMHH.json` (`Trà Ô Long`, `Trà Xoài`, `Sữa tươi trân châu đường đen` — bảo vệ `TC-B05`) |
| `npm run build` | **PASS** | `next build` sạch (35 App API + 5 Pages API = 40 API routes) |

---

## 2. Vòng 1: Kết Quả Kiểm Thử Webapp Live & Rà Soát Mã Nguồn

### 2.1. Kiểm thử Live (`https://h2milktea-doan.vercel.app`)
- **Độ ổn định mạng & Console:** `0` lỗi JS Console, `0` lỗi HTTP `5xx` trên toàn bộ route đang vận hành (`/`, `/login`, `/register`, `/order`, `/order/menu`, `/order/cart`, `/dashboard`, `/pos`, `/kitchen`, `/orders`, `/menu/*`, `/inventory/*`, `/reports/*`, `/khachhang`, `/nhanvien`, `/receipt-settings`). *(Ghi chú: `/reports/revenue` trả 404 vì hệ thống dùng `/reports/sales` và `/reports/dashboard`.)*
- **Các lỗi P0/P1 thực tế phát hiện trên bản live:**
  1. **[P0 — ĐÃ SỬA ở Đợt 2 `AUD-08`]** `/menu/cauhinhnguyenlieu`: COGS hiển thị vọt tới `2.075.000.000 đ/ly` (lãi gộp 0%) do `Số lượng quy đổi` bị nhân ngược hệ số `g/ml → Kg/Lít` không được chuẩn hóa khi `convertedQty > 0`.
  2. **[P0 — ĐÃ SỬA ở Đợt 2 `AUD-09`]** `/nhanvien`: KPI nhân sự cộng sai (`Tổng = 7`, `Quản trị viên = 2`, `Nhân viên = 0` vì lọc cứng `=== 'Nhân viên'`, bỏ sót `Thu ngân`, `Pha chế`, `Quản lý`).
  3. **[P1 — ĐÃ SỬA ở Đợt 2 `AUD-10`]** `GlobalAssistant`: Câu hỏi dữ liệu thật `"doanh thu hôm nay"` bị regex điều hướng phía client (`text.length < 22`) cướp quyền thay vì gọi Server Live ERP trả số liệu doanh thu thật.
  4. **[P1 — ĐÃ SỬA ở Đợt 2 `AUD-11`]** Đăng xuất chủ động (`Đăng xuất`) kích hoạt nhầm `useSingleActiveSession` → hiện `alert("Phiên đăng nhập đã kết thúc.")` và chuyển hướng `/?kicked=true` do nhận broadcast tự thu hồi phiên.
  5. **[P1 — ĐÃ SỬA ở Đợt 2 `AUD-12`]** `/order`: Danh sách 23 bàn không sắp xếp tự nhiên (`Bàn 11, 12, Sofa...` đứng trước `Bàn 01`) và cắt trùng tên `"Ghế quầy bar ..."` trên mobile `390px`.
  6. **[P1 — ĐÃ SỬA ở Đợt 1 `AUD-02`]** Badge `4 thiếu BOM` trên Sidebar/POS bị kẹt cache `localStorage` cũ dù DB đã phủ BOM 100% món pha chế.
  7. **[P2 — ĐÃ SỬA ở Đợt 1 & 2 `AUD-04, AUD-13, AUD-14`]** POS chế độ Danh sách ở `1015px–1116px` bị bóp tên món & xén nút `Xóa`; giỏ trống vẫn hiện `"Chọn bàn để bắt đầu"` sau khi đã chọn `Khách mua về`; `CustomerChatbot` cắt chip `"Pass Wifi"` trên mobile `390px` và cắt nhãn `Size M` ở `1280px`.
  8. **Lưu ý đồng bộ deploy:** Một số bản vá đã có sẵn trên nhánh local trước đó (`d96a840` — sửa vị trí nút nổi `QABugReporter`, ẩn nút dev ở báo cáo, v.v.) chưa được deploy lên `https://h2milktea-doan.vercel.app` nên bản live vẫn còn hiện tượng nút QA đè nút `Thanh toán` và nút `Đồng bộ DB Mẫu`. Sau khi review & deploy nhánh mới lên môi trường đồ án, các lỗi này sẽ hết đồng loạt.

---

## 3. Vòng 2: Điểm Vênh Cần Cập Nhật Thủ Công Trong 2 File Word Báo Cáo

### 3.1. Báo cáo Nghiệm thu Thực tập (`docs/report/BAO_CAO_THUC_TAP_V4.docx`)

| Chương / Mục trong Word | Số liệu / Nội dung cũ | Số liệu chuẩn thực tế hiện tại | Khuyến nghị cập nhật |
|---|---|---|---|
| **Mục 4.2.1, Hình 4.17, Bảng 4.11, Phụ lục A** | `15 bảng` vật lý | **19 bảng** vật lý (bổ sung `KHO_LEDGER`, `auth_otp_codes`, `sepay_processed_txs`, `support_feedback`) | Thay ERD bằng ảnh mới tại `docs/diagrams-compact/out/ERD.png` và cập nhật Phụ lục A khớp `docs/database/DATA_DICTIONARY.md`. |
| **Mục 4.2.2, Bảng 4.12** | `7 tệp migration` (+ 7 rollback) | **13 tệp migration** trong `supabase/migrations/*.sql` | Cập nhật Bảng 4.12 đủ 13 migration (thêm các đợt Harden RLS, ACID BOM/KHO_LEDGER, Clean Demo, NOT NULL FKs). |
| **Phụ lục B (Mục B.1)** | `35 API Route` (30 App + 5 Pages) | **40 API Route** (35 App Router + 5 Pages Router) | Bổ sung 5 route mới vào Phụ lục B. |
| **Mục 4.4 / Kết luận (L1422, L1710, L1791)** | `verify`: `364 tệp`; `npm test`: `41 tệp / 293 ca` | `verify`: **384 tệp**; `npm test`: **58 tệp / 479 ca (100% PASS)** + **39/39** Adversarial AI tests | Cập nhật đúng số liệu mới nhất để chứng minh độ phủ kiểm thử thực tế. |
| **Phụ lục A.8 & Kết luận (L114, L1810)** | `CAUHINH` mới có `4 bản ghi JSON mẫu` | DB Thực tập đã phủ **129 định mức BOM** cho **49/53 món** (100% món pha chế; 4 món ăn vặt/bánh mua sẵn) | Ghi rõ phân biệt: file JSON seed gốc có 4 mẫu, DB thực tập đã nạp đủ 129 định mức cho 49 món pha chế. |
| **Chương 4 / Kết luận AI (L1803)** | `eval:ai` đạt `55/55 mẫu (100,0%)` | **47/55 (85.5% ≥ 80%)** trên tập synthetic + **39/39 (100%)** Adversarial Safety | **BẮT BUỘC SỬA**: Trình bày trung thực `85.5%` kèm phân tích 8 ca từ chối an toàn món ngoài menu (`TC-B05` chống đánh tráo dị ứng/caffeine). |

### 3.2. Báo cáo Đồ án Tốt nghiệp (`DoAnTotNghiep_Ban_Nop_Chinh_Thuc_V2_TranVanTien.docx`)

| Chương / Mục trong Word | Số liệu / Nội dung cũ | Số liệu chuẩn thực tế hiện tại | Khuyến nghị cập nhật |
|---|---|---|---|
| **Chương 3 (L902, L1606–1609) & Kết luận (L2370, L2750)** | Tuyên bố đã tích hợp `store_id` & **Multi-Tenant SaaS RLS** | Hệ thống thực tế là **Single-Tenant** cho H2MilkTea (chưa có bảng `stores` / cột `store_id`) | **RỦI RO P0 PHẢN BIỆN**: Gỡ bỏ hoàn toàn tuyên bố đã triển khai Multi-Tenant/store_id, chuyển sang mục *Hướng phát triển tương lai*. |
| **Chương 3 (Từ điển dữ liệu L1485)** | `15 bảng vật lý` | **19 bảng vật lý** | Đồng bộ Từ điển dữ liệu & Hình ERD theo `docs/database/DATA_DICTIONARY.md` & `docs/diagrams-compact/out/ERD.png`. |
| **Chương 3 & 4 (L886, L917–918, L2204, Bảng 4.2 L2241, L2443–2446)** | `39 bộ kiểm thử Vitest (283 kịch bản, 100% PASS)` | **58 bộ kiểm thử Vitest (479 kịch bản, 100% PASS)** + **39/39** Adversarial AI tests | Cập nhật đồng bộ toàn bộ Bảng 4.2 và lệnh minh họa `npx vitest run`. |
| **Chương 4 (Bảng đánh giá AI L2669–2689)** | Ghi `100,0%` tất cả nhóm `eval:ai` | **85.5% (47/55)** synthetic + **100% (39/39)** Adversarial Security & Anti-Hallucination | Trình bày trung thực kèm Error Analysis (8 ca từ chối món ngoài thực đơn). |

---

## 4. Vòng 3: Danh Sách Toàn Bộ Lỗi Đã Phát Hiện & Sửa Thành Công

| Mức | ID | Hạng mục đã khắc phục | File đã sửa | Trạng thái |
|---|---|---|---|---|
| **P0** | `AUD-08` | Chuẩn hóa `computeBomItemCost()` chống lỗi nhân ngược hệ số `g/ml → Kg/Lít` gây COGS 2 tỷ/ly tại `/menu/cauhinhnguyenlieu` | `src/lib/inventory/bomHelpers.ts`, `src/app/(dashboard)/menu/cauhinhnguyenlieu/page.tsx` | `[x]` Hoàn tất |
| **P0** | `AUD-09` | Sửa phép cộng KPI nhân sự `/nhanvien` để `Quản trị & Quản lý + Nhân viên vận hành = Tổng nhân viên` | `src/app/(dashboard)/nhanvien/components/EmployeeStats.tsx` | `[x]` Hoàn tất |
| **P1** | `AUD-01` | Sửa lỗi single-pass alias `tsnt` → `'tra sua topping thach cu nang'` (nâng `eval:ai` từ 83.6% → 85.5%) | `src/lib/ai/aliases.ts` | `[x]` Hoàn tất |
| **P1** | `AUD-02` | Luôn đồng bộ lại số món thiếu BOM từ API khi mount Sidebar, chống kẹt cache `localStorage` cũ (`4 thiếu BOM`) | `src/components/ui/sidebar.tsx` | `[x]` Hoàn tất |
| **P1** | `AUD-03` | Đồng bộ ngay trạng thái bàn `'Trống'` khi xóa/giảm đến món cuối trong `usePOS.ts` & nhánh sync draft rỗng | `src/app/(dashboard)/pos/hooks/usePOS.ts` | `[x]` Hoàn tất |
| **P1** | `AUD-10` | Chặn regex điều hướng client trong `GlobalAssistant` cướp câu hỏi dữ liệu (`"doanh thu hôm nay"`, `"tồn kho sắp hết"`) | `src/components/assistant/GlobalAssistant.tsx` | `[x]` Hoàn tất |
| **P1** | `AUD-11` | Đánh dấu `h2_intentional_logout` khi tự đăng xuất để không còn bật nhầm `alert()` & `/?kicked=true` | `src/utils/authUtils.ts`, `src/hooks/useSingleActiveSession.ts` | `[x]` Hoàn tất |
| **P1** | `AUD-12` | Sắp xếp tự nhiên danh sách bàn trên `/order` và hiển thị 2 dòng gọn tránh cắt `"Ghế quầy bar 02/03/04"` | `src/app/order/page.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-04` | Sửa responsive `ProductGrid` (List 1 cột `< xl`, `break-normal`) & `CartSidebar` header `flex-wrap` chống xén nút `Xóa` ở `1015px–1116px` | `src/app/(dashboard)/pos/components/ProductGrid.tsx`, `CartSidebar.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-05` | Bổ sung `resolvePageContext(pathname)` đầy đủ route con (`/reports/*`, `/inventory/*`, `/menu/*`, `/settings/*`) cho `GlobalAssistant` | `src/components/assistant/GlobalAssistant.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-06` | Chuẩn hóa chữ hoa/thường đơn vị tính (`Ly` vs `ly`) trên `/reports/bestsellers` | `src/app/(dashboard)/reports/bestsellers/page.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-13` | Cập nhật thông điệp giỏ hàng trống trong `CartSidebar` khi đã chọn bàn / `Khách mua về` | `src/app/(dashboard)/pos/components/CartSidebar.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-14` | Sửa `CustomerChatbot` `flex-wrap` chip gợi ý (hết cắt `"Pass Wifi"` trên mobile) & `whitespace-nowrap` nút `Size M/L` | `src/app/order/components/CustomerChatbot.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-07` | Viết bộ kiểm thử hồi quy 11 ca khóa chặt toàn bộ `AUD-01` → `AUD-14` | `tests/unit/defense-audit-regression.test.ts` | `[x]` Hoàn tất |

---

## 5. Nhật Ký Commit Cục Bộ (Nhánh `fix/defense-readiness-audit`)

| Đợt | Commit Hash | Phạm vi | Bằng chứng kiểm chứng |
|---|---|---|---|
| Baseline | `4f62149` | Snapshot WIP AI Permissions & POS Multi-op | `verify` PASS, `tsc` 0 lỗi, `test` 57/468 PASS, `build` PASS |
| Đợt 1 | `03536b3` | Vá `AUD-01` → `AUD-07` (alias `tsnt`, Sidebar BOM cache, POS empty-table sync, responsive `1015px–1116px`, `GlobalAssistant` pageContext, unit casing `/reports/bestsellers`, 6 regression tests) | `verify` PASS (384 files), `tsc` 0 lỗi, `test` **58/474 PASS**, `eval:adversarial` **39/39**, `eval:ai` **47/55 (85.5%)**, `build` PASS |
| Đợt 2 | `fe4d6cd` | Vá `AUD-08` → `AUD-14` (COGS `computeBomItemCost`, Staff KPI `/nhanvien`, chống AI hijack `"doanh thu hôm nay"`, sửa logout `?kicked=true`, sắp xếp bàn `/order`, `CartSidebar` empty state, `CustomerChatbot` mobile wrap, +5 regression tests) | `verify` PASS (384 files), `tsc` 0 lỗi, `test` **58/479 PASS**, `eval:adversarial` **39/39**, `eval:ai` **47/55 (85.5%)**, `build` PASS |
| Đợt 3 | *(commit gộp vào `exp/thesis-perfect`)* | Vá `AUD-15` → `AUD-18` (phân trang `/orders` 25 dòng/trang, bọc `.catch` từng bảng `useMaterialInventory`, chú thích VAT `/order/cart`, cập nhật domain `/receipt-settings` & ảnh `SP004` Bạc xỉu, +3 regression tests) | `verify`, `tsc`, `test` **58/482 PASS**, `eval:adversarial` **39/39**, `build` PASS |

---

## 6. Hạng Mục Tồn Đọng (Non-Blocking — Để Phiên Sau Hoặc Dọn Dữ Liệu Demo)

1. **Deploy & kiểm chứng lại trên Vercel đồ án:** Sau khi người dùng review nhánh `fix/defense-readiness-audit` và đồng ý push/deploy lên môi trường `https://h2milktea-doan.vercel.app`, chạy lại 1 lượt smoke-test nhanh để xác nhận các bản vá từ `d96a840`, `f4628e9`, `03536b3` và Đợt 2 đều đã lên live.
2. **Dữ liệu ảnh `DMHH` trên DB demo (`qhvgvoisewsssoouuinq`):** Cập nhật ảnh thật cho `SP004` (`Bạc xỉu`, đang dùng nhầm ảnh nước ép dưa hấu) và nhóm món `SP030–SP053` (hiện fallback emoji 🧋 trên `/order/menu`).
3. **Đồng bộ hiển thị VAT giữa `/order/cart` và `/pos`:** Hiện `/pos` áp thuế VAT theo cấu hình (`10%`) còn `/order/cart` hiển thị giá chưa cộng VAT — cân nhắc thêm chú thích *"Giá chưa bao gồm VAT (nếu áp dụng)"* hoặc đọc `vatSettings` chung.
4. **Phân trang bảng `/orders` & dọn cảnh báo ESLint `no-explicit-any`:** Tách phân trang 25–50 dòng/trang trên `/orders` (thay vì render cả 387 dòng trên Trang 1) và giảm dần cảnh báo `no-explicit-any` trong đợt tối ưu kỹ thuật kế tiếp.
5. **Thống nhất nguồn đồng bộ dữ liệu trang `/menu/nguyenlieu` & `/inventory/forecast`:** Kiểm tra nhanh trường hợp mạng chậm khiến 4 thẻ summary `/menu/nguyenlieu` giữ skeleton `"Đang tải..."` khi API `NHAPXUATKHO` chậm phản hồi.

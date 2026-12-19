# Báo Cáo Kiểm Toán Tự Chủ Trước Bảo Vệ — H2MilkTea Defense Readiness Audit

- **Ngày thực hiện:** `19/12/2026`
- **Nhánh làm việc cô lập:** `fix/defense-readiness-audit` (tách từ `refactor/codebase-structure`, commit nền sạch: `4f62149`)
- **Môi trường kiểm chứng an toàn:** Supabase thí nghiệm Ref `qhvgvoisewsssoouuinq` (xác nhận qua `npm run check-env`, tách biệt hoàn toàn với Production `yeblrlzyellcawfleeox` / `uhnrkyzicqhozwlimvew`)
- **Webapp Live kiểm thử:** `https://h2milktea-doan.vercel.app`

---

## 1. Kết Quả Kiểm Chứng Nền (Baseline)

| Công cụ / Cửa kiểm chứng | Kết quả nền (`4f62149`) | Ghi chú |
|---|---|---|
| `npm run check-env` | **PASS** | Ref `qhvgvoisewsssoouuinq` hợp lệ, không trỏ DB Production |
| `npm run verify` | **PASS** | Quét sạch **384 file** TypeScript/React (0 bare hooks, 0 `.toFixed()` lỗi) |
| `npx tsc --noEmit` | **PASS** | Exit code `0` (0 lỗi TypeScript) |
| `npm test` (Vitest) | **PASS — 57 tệp / 468 ca (100%)** | Thời gian ~6.49s |
| `npm run eval:adversarial` | **PASS — 39/39 ca (100%)** | Chống Prompt Injection, Anti-Hallucination (`TC-B05`), RBAC AI |
| `npm run eval:ai` | **PASS ngưỡng — 46/55 ca (83.6% ≥ 80%)** | 8/9 ca trượt do hàng rào an toàn chống đánh tráo món không có trong `DMHH.json` (`Trà Ô Long`, `Trà Xoài`, `Sữa tươi trân châu đường đen` — bảo vệ `TC-B05`); 1 ca trượt do lỗi single-pass alias `tsnt` |
| `npm run build` | **PASS** | `next build` sạch (35 App API + 5 Pages API = 40 API routes) |
| `npm run lint` | **PASS (chỉ còn Warning)** | 0 Error; còn các cảnh báo `@typescript-eslint/no-explicit-any` & `react-hooks/exhaustive-deps` |

---

## 2. Vòng 1: Kết Quả Kiểm Thử Webapp Live & Rà Soát Mã Nguồn

> *(Đang chờ kết quả chi tiết từ `browser` subagent trên `https://h2milktea-doan.vercel.app` để bổ sung vào mục 2.1; mục 2.2 ghi nhận các phát hiện đã xác minh trực tiếp trong mã nguồn local.)*

### 2.1. Kiểm thử Live (`https://h2milktea-doan.vercel.app`)
- *(Đang chạy kiểm thử tự động ở 3 viewport: `1280×800`, `1015×768`, `390×844` — sẽ cập nhật ngay khi có kết quả)*

### 2.2. Phát hiện qua rà soát mã nguồn local
1. **Stale `localStorage` BOM Cache (`sidebar.tsx:84-119`)**: `readBomCount()` chỉ gọi API tính lại số món thiếu BOM khi `localStorage` chưa có key `h2_unconfigured_bom_count`. Nếu máy từng lưu `'4'` từ phiên cũ, Sidebar & POS bị kẹt hiển thị `4 thiếu BOM` vĩnh viễn dù BOM đã phủ 100%.
2. **Bàn kẹt trạng thái `Đang phục vụ (0 món)` sau khi xóa giỏ (`usePOS.ts:254-258`)**: Hàm `clearCart()` xóa giỏ local và hủy autosave nhưng không gọi `updateTableStatus(selectedTableId, 'Trống')`, khiến `TableModal` vẫn hiện bàn đang có khách dù giỏ rỗng 0 món.
3. **Lỗi alias single-pass `tsnt` (`src/lib/ai/aliases.ts:20`)**: `'tsnt'` ánh xạ sang `'tra sua nuong'` thay vì ánh xạ thẳng sang `'tra sua topping thach cu nang'` như dòng 49, khiến câu lệnh `"1 tsnt 70 đá"` (`test-23`) không khớp được món.
4. **Vỡ layout POS ở màn hình laptop hẹp `1015px–1279px` (`ProductGrid.tsx:145,327` & `CartSidebar.tsx:305-393`)**:
   - `ProductGrid` chế độ Danh sách dùng `md:grid-cols-2` + `break-words`, ép cột tên món còn quá hẹp khi mở cùng Sidebar + CartSidebar và gây rớt chữ giữa từ (`Tiramis u`).
   - `CartSidebar` header đặt `Đơn hàng (N)` + `Trực tuyến` cùng hàng với 3 nút `QR / In tem / Xóa` không `flex-wrap`, làm nút `Xóa` bị xén mép ở màn hình `1015px–1116px`.
5. **Ngữ cảnh trang `GlobalAssistant` rơi về mặc định (`GlobalAssistant.tsx:214`)**: `PAGE_CONTEXT_MAP[pathname]` chỉ tra cứu khớp tuyệt đối, nên mọi route con (`/reports/sales`, `/reports/customers`, `/reports/bestsellers`, `/reports/comprehensive`, `/reports/staff`, `/inventory/*`, `/menu/nguyenlieu`, `/menu/cauhinhnguyenlieu`, `/nhanvien`, `/settings/*`, `/settingdata`) đều bị câu chào gắn nhầm `"H2 MilkTea Dashboard"`.
6. **Lệch hoa/thường đơn vị tính trên `/reports/bestsellers` (`bestsellers/page.tsx:164,245`)**: Trộn lẫn `'Ly'` từ DB và `'ly'` fallback trên cùng bảng thống kê.

---

## 3. Vòng 2: Đối Chiếu Chéo Webapp ↔ 2 Bản Báo Cáo Word (Cần Cập Nhật Thủ Công Trong File `.docx`)

### 3.1. Báo cáo Nghiệm thu Thực tập (`docs/report/BAO_CAO_THUC_TAP_V4.docx`)

| Chương / Mục trong Word | Nội dung cũ trong báo cáo V4 | Giá trị chuẩn thực tế hiện tại | Rủi ro phản biện & Khuyến nghị cập nhật |
|---|---|---|---|
| **Mục 4.2.1, Hình 4.17, Bảng 4.11, Phụ lục A** | `15 bảng` vật lý (11 nghiệp vụ + 4 vận hành/AI) | **19 bảng** vật lý (đã bổ sung `KHO_LEDGER`, `auth_otp_codes`, `sepay_processed_txs`, `support_feedback` / theo `docs/erd.md` & `DATA_DICTIONARY.md`) | Hội đồng mở Supabase/ERD sẽ thấy 19 bảng → Cập nhật danh mục & ERD 19 bảng (ảnh sẵn tại `docs/diagrams-compact/out/ERD.png`). |
| **Mục 4.2.2, Bảng 4.12** | `7 tệp migration` (+ 7 rollback) | **13 tệp migration** trong `supabase/migrations/*.sql` | Cập nhật số lượng migration lên **13 tệp** (bổ sung các đợt Harden RLS, ACID BOM/KHO_LEDGER, Clean Demo, NOT NULL FKs). |
| **Phụ lục B (Mục B.1)** | `35 API Route` (30 App + 5 Pages) | **40 API Route** (35 `src/app/api/**/route.ts` + 5 `src/pages/api/**/*.ts`) | Bổ sung 5 route mới vào Phụ lục B (`/api/pos/invoices/cancel`, `/api/support/*`, `/api/ai/settings`, v.v.). |
| **Mục 4.4 / Kết luận (L1422, L1710, L1791)** | `npm run verify`: `364 tệp`; `npm test`: `41 tệp / 293 ca` | `npm run verify`: **384 tệp**; `npm test`: **57 tệp / 468+ ca (100% PASS)** + `39/39` Adversarial AI tests | Cập nhật số liệu kiểm thử mới nhất để thể hiện độ phủ hồi quy & bảo mật cao hơn nhiều. |
| **Phụ lục A.8 & Kết luận (L114, L1810)** | `CAUHINH` mới có `4 bản ghi JSON mẫu`, quản lý cần nhập thêm cho 53 món | DB Thực tập (`qhvgvoisewsssoouuinq`) đã phủ **129 định mức BOM** cho **49/53 món** (100% món pha chế; 4 món ăn vặt/bánh mua sẵn không cần BOM) | Cập nhật đúng thực tế DB demo (`129 định mức BOM / 49 món pha chế`), giữ chú thích file seed JSON nền `src/data/CAUHINH.json` có 4 bản ghi mẫu. |
| **Chương 4 / Kết luận AI (L1803)** | `eval:ai` đạt `55/55 mẫu (100,0%)` | Sau khi bật hàng rào chống đánh tráo món gây dị ứng/caffeine (`TC-B05`, 39/39 adversarial), bộ synthetic `eval/ai/test.jsonl` đạt **47/55 (85.5%)** (từ chối đúng 8 mẫu hỏi món không có trong thực đơn `DMHH.json`) | **RẤT QUAN TRỌNG**: Không ghi 100% nếu chạy `npm run eval:ai` trực tiếp trước hội đồng chỉ ra 85.5%. Trình bày trung thực: **85.5% trên tập synthetic + 39/39 (100%) Adversarial Safety**, giải thích rõ 8 ca từ chối là hành vi an toàn chống ảo giác (`TC-B05`). |

### 3.2. Báo cáo Đồ án Tốt nghiệp (`DoAnTotNghiep_Ban_Nop_Chinh_Thuc_V2_TranVanTien.docx`)

| Chương / Mục trong Word | Nội dung cũ trong báo cáo ĐATN V2 | Giá trị chuẩn thực tế hiện tại | Rủi ro phản biện & Khuyến nghị cập nhật |
|---|---|---|---|
| **Chương 3 (L902, L1606–1609) & Kết luận (L2370, L2750)** | Tuyên bố CSDL đã tích hợp `store_id` và chính sách **Multi-Tenant SaaS RLS** | Hệ thống thực tế là **Single-Tenant** cho quán H2MilkTea (chưa có bảng `stores` hay cột `store_id` trên các bảng nghiệp vụ) | **RỦI RO P0 PHẢN BIỆN**: Bắt buộc gỡ tuyên bố "đã tích hợp `store_id` / Multi-Tenant RLS", chuyển hẳn sang mục *Hướng phát triển tương lai*. |
| **Chương 3 (Từ điển dữ liệu L1485)** | Mô tả `15 bảng vật lý` | **19 bảng vật lý** (khớp `docs/database/DATA_DICTIONARY.md` & `docs/diagrams-compact/out/ERD.png`) | Đồng bộ Từ điển dữ liệu & ERD lên 19 bảng. |
| **Chương 3 & Chương 4 (L886, L917–918, L2204, Bảng 4.2 L2241, L2443–2446)** | `39 bộ kiểm thử tự động Vitest (283 kịch bản, 100% PASS)` | **57 bộ kiểm thử tự động Vitest (468+ kịch bản, 100% PASS)** + **39/39 ca Adversarial AI** | Cập nhật toàn bộ bảng 4.2 và câu lệnh mẫu `npx vitest run`. |
| **Chương 4 (Bảng đánh giá AI L2669–2689)** | Ghi `100,0%` tất cả nhóm `eval:ai` | **85.5% (47/55)** trên tập synthetic (8 ca từ chối an toàn món ngoài menu) + **100% (39/39)** trên tập Adversarial Security & Anti-Hallucination | Trình bày trung thực kèm bảng Error Analysis; điểm học thuật sẽ cao hơn nhiều so với số 100% dễ bị bắt bẻ. |
| **Landing Page vs Báo cáo** | Landing Page ghi `15 Phân hệ ERP • 53 Thực đơn Chuẩn • 129 Định mức BOM` | Khớp với 15 phân hệ nghiệp vụ chính, 53 món `DMHH` và 129 định mức BOM trên DB demo | Giữ nhất quán khi trình bày giữa Landing Page, Dashboard và báo cáo. |

---

## 4. Vòng 3: Danh Sách Lỗ Hổng & Kế Hoạch Khắc Phục Theo Thứ Tự Ưu Tiên

| Mức | ID | Hạng mục | File liên quan | Trạng thái |
|---|---|---|---|---|
| **P1** | `AUD-01` | Sửa lỗi single-pass alias `tsnt` → `'tra sua topping thach cu nang'` | `src/lib/ai/aliases.ts`, `tests/unit/defense-audit-regression.test.ts` | `[x]` Hoàn tất |
| **P1** | `AUD-02` | Sửa kẹt cache `localStorage` `h2_unconfigured_bom_count` ở Sidebar | `src/components/ui/sidebar.tsx` | `[x]` Hoàn tất |
| **P1** | `AUD-03` | Đồng bộ ngay trạng thái bàn `'Trống'` khi xóa/giảm đến món cuối trong `usePOS.ts` | `src/app/(dashboard)/pos/hooks/usePOS.ts` | `[x]` Hoàn tất |
| **P2** | `AUD-04` | Sửa vỡ layout `ProductGrid` (List 1 cột `< xl`, `break-normal`) & nút `Xóa` trong `CartSidebar` ở `1015px–1116px` | `src/app/(dashboard)/pos/components/ProductGrid.tsx`, `CartSidebar.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-05` | Bổ sung `resolvePageContext(pathname)` đầy đủ route con cho `GlobalAssistant` | `src/components/assistant/GlobalAssistant.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-06` | Chuẩn hóa chữ hoa/thường đơn vị tính (`Ly` vs `ly`) trên `/reports/bestsellers` | `src/app/(dashboard)/reports/bestsellers/page.tsx` | `[x]` Hoàn tất |
| **P2** | `AUD-07` | Bổ sung Unit Test hồi quy cho toàn bộ đợt sửa `AUD-01` → `AUD-06` | `tests/unit/defense-audit-regression.test.ts` | `[x]` Hoàn tất |

---

## 5. Nhật Ký Các Đợt Sửa & Commit Cục Bộ

| Đợt | Commit | Phạm vi sửa | Bằng chứng kiểm chứng |
|---|---|---|---|
| Baseline | `4f62149` | Snapshot WIP AI Permissions & POS Multi-op | `verify` PASS, `tsc` PASS, `test` 57/468 PASS, `build` PASS |
| Đợt 1 | *(commit tiếp theo)* | Vá `AUD-01` → `AUD-07` (alias `tsnt`, BOM cache Sidebar, sync bàn trống POS, responsive `1015px–1116px`, `GlobalAssistant` pageContext, unit casing `/reports/bestsellers`, 6 regression tests) | `verify` PASS (384 files), `tsc` 0 lỗi, `test` **58/474 PASS**, `eval:adversarial` **39/39 PASS**, `eval:ai` **47/55 (85.5%)**, `build` PASS |

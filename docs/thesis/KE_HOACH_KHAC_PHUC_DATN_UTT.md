# KẾ HOẠCH KHẮC PHỤC & THEO DÕI TIẾN ĐỘ ĐỒ ÁN TỐT NGHIỆP (H2MILKTEA – UTT)

**Tài liệu gốc đối chiếu:** [AUDIT_HOI_DONG_PHAN_BIEN_UTT.md](file:///d:/Documents/H2MilkTea/docs/AUDIT_HOI_DONG_PHAN_BIEN_UTT.md)  
**Điểm thẩm định ban đầu:** `4.8 / 10` → **Mục tiêu sau 6 Đợt:** `8.5 – 9.0 / 10`  
**Báo cáo chính thức cần đồng bộ:** `DoAnTotNghiep_Ban_Nop_Chinh_Thuc_V2_TranVanTien.docx`

> **NGUYÊN TẮC AN TOÀN BẮT BUỘC XUYÊN SUỐT 6 ĐỢT:**
> 1. Toàn bộ thao tác chỉnh sửa mã nguồn, migration và kiểm thử **chỉ thực hiện trên nhánh `exp/thesis-perfect` và môi trường/DB Supabase đồ án**, tuyệt đối không tác động trực tiếp vào nhánh `master` hay dữ liệu quán thực tế.
> 2. Mỗi đợt hoàn thành phải qua đủ 3 cửa kiểm chứng: `npm run test` (Vitest) xanh + `npm run build` sạch + kiểm thử trực tiếp trên trình duyệt.
> 3. **Không tự ý `git push` hoặc chạy migration lên DB thật** khi chưa có xác nhận đồng ý của người dùng.
> 4. Quy ước trạng thái: `[ ]` Chưa làm · `[~]` Đang làm · `[x]` Hoàn thành.

---

## BẢNG TỔNG QUAN TIẾN ĐỘ 6 ĐỢT

| Đợt | Trọng tâm | Mức | Trạng thái | Mục tiêu điểm | Ghi chú cập nhật |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **Đợt 1** | Vá sạch 6 lỗ hổng Bảo mật, Auth SSR & Phân quyền RBAC | **P0** | `[x]` Hoàn thành | Bảo mật: `3.5 → 8.5` | Đạt đủ **3/3 cửa kiểm chứng**: `50/50` files (`387/387` tests PASS), `next build` sạch, đã áp dụng migration SQL & kiểm chứng trực tiếp 100% xanh trên `https://h2milktea-doan.vercel.app` (`ae0b2c2`) |
| **Đợt 2** | Chuẩn hóa CSDL (FK, `TIMESTAMPTZ`), RPC trừ kho BOM & Công thức Doanh thu | **P0** | `[x]` Hoàn thành | CSDL: `4.2 → 8.2` | Đạt đủ **3/3 cửa kiểm chứng**: `51/51` files (`393/393` tests PASS), `next build` sạch, đã chạy migration `202612100002_phase2_schema_acid_bom.sql` & nghiệm thu trực tiếp 100% xanh trên `https://h2milktea-doan.vercel.app` (`dd80008`) |
| **Đợt 3** | Làm sạch Web Demo, Đồng nhất số liệu 3 trang Kho/Dashboard & Sửa UI/UX | **P0** | `[x]` Hoàn thành | Chức năng/UI: `5.3 → 8.0` | Đạt đủ **3/3 cửa kiểm chứng**: `52/52` files (`397/397` tests PASS), `next build` sạch, đã dọn DB demo (4 tài khoản chuẩn, phủ BOM `49/53` món, `52/52` NVL có giá & tồn) và nghiệm thu trực tiếp `12/12` route `200` trên `https://h2milktea-doan.vercel.app` (`be07462`) |
| **Đợt 4** | Bổ sung Ca làm việc (Kết két), Size/Topping/Voucher động & Hợp nhất Kiến trúc | **P1** | `[ ]` Chưa làm | Nghiệp vụ: `6.0 → 8.5` | Chờ xong Đợt 3 |
| **Đợt 5** | Thực nghiệm định lượng thật (Concurrency, AI Eval, Pilot quán & SUS) | **P2** | `[ ]` Chưa làm | Điểm cộng khác biệt | Chờ xong Đợt 4 |
| **Đợt 6** | Đại tu & Đồng bộ 1-1 báo cáo `.docx` theo chuẩn ĐATN UTT | **P0** | `[ ]` Chưa làm | Báo cáo: `4.5 → 8.8` | Thực hiện sau khi hệ thống ổn định |

---

## ĐỢT 1 (P0): VÁ SẠCH 6 LỖ HỔNG BẢO MẬT, AUTH SSR & PHÂN QUYỀN RBAC

**Mục tiêu:** Chặn hoàn toàn việc đọc trộm dữ liệu kinh doanh/PII/IP khi chưa đăng nhập, bỏ tin cookie giả, đóng chuỗi chiếm quyền Admin và ngăn truy cập trái phép theo vai trò (Thu ngân/Pha chế).

### Checklist công việc
- [x] **1.1.** Xóa bỏ cơ chế fallback tin cookie `staffUser` / `authToken` giả tại `src/lib/supabase/server.ts` (dòng 148–175); `getAuthenticatedStaff()` chỉ chấp nhận Supabase Auth JWT đã xác thực qua `supabase.auth.getUser()` (đối chiếu kỹ luồng login client ở `src/app/login.tsx` và `src/utils/authUtils.ts` để không làm gãy đăng nhập hợp lệ).
- [x] **1.2.** Tích hợp `@supabase/ssr` `createServerClient` trong `src/middleware.ts` để xác thực phiên thực; bổ sung bảng ánh xạ phân quyền `ROLE_ROUTE_GUARD` chặn ngay từ server khi Thu ngân/Pha chế gõ URL `/reports/*`, `/nhanvien`, `/settingdata`, `/settings/*`, `/pos`; xóa 6 route chết khỏi `validRoutes` (`/inventory/products`, `/inventory/categories`, `/inventory/customers`, `/inventory/orders`, `/inventory/reports`, `/settings/store-info`).
- [x] **1.3.** Khóa Auth + RBAC tại `src/app/api/db/route.ts`: `GET` bắt buộc đăng nhập (`401`), chặn `DSNV` với non-Admin (`403`), lọc bỏ cột `Giá vốn` `DMHH` với vai trò không phải Admin/Quản lý; `POST` kiểm soát theo ma trận `(table, action)` chặn nhân viên thường sửa/xóa `HOADON`, `HOADONDETAIL`, `DMHH`, `CAUHINH`, `NGUYENLIEU`, `NHAPXUATKHO`, `KIEMKEKHO`, `NHACUNGCAP`, `DSNV`.
- [x] **1.4.** Khóa Auth + RBAC tại `src/app/api/auth/session/route.ts`: bắt buộc xác thực ở cả `GET`, `POST`, `DELETE`; `GET ?action=list` chỉ Admin (`403`); `POST`/`DELETE` chỉ cho phép thao tác trên chính `user.id` của bản thân hoặc phải là Admin.
- [x] **1.5.** Hoàn thiện và đưa vào commit bản vá 401/403 tại `src/app/api/auth/create-user/route.ts`, đồng thời ngừng ghi mật khẩu plaintext vào `DSNV`.
- [x] **1.6.** Bổ sung kiểm tra vai trò Thu ngân/Quản lý/Admin tại `src/app/api/pos/orders/decision/route.ts` (chặn Pha chế tự duyệt/hủy đơn QR); xóa hành vi gán `payment_status = 'paid'` không tạo hóa đơn ở nhánh `dismiss`/`complete`.
- [x] **1.7.** Sửa lỗi đọc sai thuộc tính `staff.username` thành `staff.user_metadata?.username` tại `src/app/api/db/manage/route.ts` (dòng 241) và `src/app/api/backup/restore/route.ts` (dòng 26).
- [x] **1.8.** Khóa hoặc gắn mã mời/phê duyệt Admin cho `src/app/api/auth/register/route.ts` (không tự động cấp sẵn quyền POS/KDS cho người lạ tự đăng ký).
- [x] **1.9.** Xóa toàn bộ việc đọc/ghi mật khẩu plaintext vào cột `DSNV.password` ở `register`, `create-user`, `change-password`, `forgot-password`, `db/manage`, `backup/restore`; dọn sạch mật khẩu cứng trong `src/data/DSNV.json`.
- [x] **1.10.** Chuyển lưu mã OTP tại `src/app/api/auth/forgot-password/route.ts` từ `app_settings` sang bảng riêng `auth_otp_codes` (RLS chặn hoàn toàn `anon`/`authenticated`), sinh OTP bằng `crypto.randomInt(100000, 1000000)`, lưu hash SHA-256, giới hạn tối đa 5 lần nhập sai; bắt buộc đăng nhập hợp lệ tại `src/app/api/auth/change-password/route.ts`.
- [x] **1.11.** Tạo migration `supabase/migrations/202612100001_harden_rls.sql` (kèm file rollback) siết chặt RLS trên PostgreSQL theo vai trò thực sự (thu hồi `SELECT` công khai của `authenticated` trên `DSNV` và `app_settings`, thu hồi `using (true)` trên 8 bảng nghiệp vụ) và thu hồi `grant execute on function pos_pay_order to authenticated` (chỉ cấp cho `service_role`).
- [x] **1.12.** Vá `src/app/api/pos/checkout/route.ts`: luôn tra cứu đơn giá gốc từ `DMHH` trên server, tính lại `subtotal`, `vat`, `discount` (kiểm tra hạng thẻ thật từ `KHACHHANG`, giới hạn chiết khấu tay theo quyền), chặn giá/số lượng `<= 0`.
- [x] **1.13.** Vá `src/pages/api/payment/sepay-webhook.ts`: bắt buộc có `SEPAY_WEBHOOK_SECRET` (HMAC-SHA256 `X-SePay-Signature`) hoặc `SEPAY_API_KEY` (fail-closed `503`/`401` nếu thiếu), xác minh `transferAmount >= expectedNetTotal`, lọc `.eq('payment_status', 'unpaid')` khi cập nhật `pos_orders`, lưu `sepay_tx_id` vào DB (unique) thay vì `Set` trong RAM.
- [x] **1.14.** Bật bắt buộc xác thực chữ ký HMAC `verifyTableQrToken()` (trả `HTTP 403` thay vì `console.warn`) khi `FEATURE_QR_TOKEN === 'true'` tại `src/app/api/orders/route.ts`.
- [x] **1.15.** Xóa hiển thị mã PIN `2026` khỏi giao diện tại `src/app/(dashboard)/settingdata/page.tsx` và chuyển kiểm tra mã xác thực (nếu giữ) về biến môi trường phía server.
- [x] **1.16.** Viết bộ kiểm thử hồi quy bảo mật `tests/unit/security-rbac-regression.test.ts` (≥ 15 test cases), chạy `npm run test` & `npm run build` xanh, kiểm thử xác minh trên trình duyệt.

### Tiêu chí nghiệm thu Đợt 1
- Chưa đăng nhập gọi `GET /api/db?table=HOADON|KHACHHANG|DSNV` và `GET /api/auth/session?action=list` đều trả **`HTTP 401`**.
- Gửi cookie giả `staffUser={"username":"admin"}` tới `/api/db/manage` trả **`HTTP 401`**.
- Tài khoản Pha chế gõ trực tiếp `/reports/sales`, `/nhanvien`, `/settingdata`, `/pos` bị chặn/chuyển hướng.
- `POST /api/pos/checkout` với `price: 0` hoặc `quantity: -5` bị từ chối `400` hoặc server tự tính đúng giá gốc từ `DMHH`.
- Toàn bộ Vitest (`npm run test`) và `npm run build` PASS.

---

## ĐỢT 2 (P0): CHUẨN HÓA CSDL, GIAO DỊCH ACID TRỪ KHO BOM & CÔNG THỨC DOANH THU

**Mục tiêu:** Khép kín mạch dữ liệu *Bán hàng → Trừ kho BOM → Tích điểm khách → Báo cáo doanh thu thuần → Hủy đơn hoàn kho*, khắc phục toàn bộ thiếu sót thiết kế quan hệ trong CSDL.

### Checklist công việc
- [x] **2.1.** Tạo migration chuẩn hóa Khóa ngoại (`FOREIGN KEY`) sau khi dọn bản ghi mồ côi: `HOADONDETAIL → HOADON/DMHH`, `CAUHINH → DMHH/NGUYENLIEU`, `pos_orders → DSBAN` (kèm rollback).
- [x] **2.2.** Bổ sung cột thời gian chuẩn `created_at TIMESTAMPTZ DEFAULT now()` (có index) cho các bảng `HOADON`, `NHAPXUATKHO`, `KIEMKEKHO`, `KHACHHANG`; backfill từ các cột `TEXT` cũ và chuyển truy vấn thống kê sang cột chuẩn.
- [x] **2.3.** Chuẩn hóa tồn kho `NGUYENLIEU`: thêm cột `"Số lượng tồn" NUMERIC(12,3) NOT NULL DEFAULT 0` + `"Đơn giá nhập gần nhất" NUMERIC(12,2) NOT NULL DEFAULT 0` và tạo bảng sổ cái biến động `KHO_LEDGER` để truy vết từng lần nhập/xuất/bán BOM/hoàn kho/kiểm kê.
- [x] **2.4.** Chuẩn hóa tên cột sai chính tả/dấu cách kép (`"Trạng thái sử dụng bàn"`, `"Lịch sử bàn"`) và tách rõ `"Tạm tính"` (subtotal) vs `"Tổng tiền"` (thực thu = `Tạm tính + VAT - Giảm giá`) trên `HOADON`.
- [x] **2.5.** Nâng cấp RPC `pos_pay_order`: trong cùng 1 transaction, khóa `NGUYENLIEU ... FOR UPDATE` trừ kho BOM theo `CAUHINH` (ghi `KHO_LEDGER`), cộng điểm & nâng hạng `KHACHHANG`, cập nhật `pos_orders` sang `payment_status='paid', order_status='completed', kitchen_status='served'`.
- [x] **2.6.** Tạo RPC `pos_cancel_invoice`: đánh dấu `HOADON."Trạng thái" = 'Đã hủy'` kèm vết kiểm toán, **hoàn trả nguyên liệu BOM vào kho** (`KHO_LEDGER`), và **trừ lại điểm/tổng chi tiêu khách hàng**.
- [x] **2.7.** Gỡ lời gọi cập nhật `KHACHHANG` rời rạc phía client trong `src/app/(dashboard)/pos/hooks/usePOS.ts` (dòng 1185–1223) vì đã xử lý nguyên tử trong RPC.
- [x] **2.8.** Sửa `src/hooks/useReportData.ts`: tính doanh thu thuần theo thực thu (đã trừ `Giảm giá`), tách hóa đơn `'Ghi nợ'` sang chỉ tiêu *Công nợ phải thu* (không cộng lẫn vào tiền thực thu), bổ sung tính Giá vốn (COGS) & Lợi nhuận gộp.
- [x] **2.9.** Sửa lỗi gộp đơn QR trong `src/app/api/pos/orders/decision/route.ts` (dòng 125–145): tách dòng theo `getLineItemKey()` giữ nguyên Size/Đường/Đá/Topping, kiểm tra `.eq('version', existingDraft.version)` (OCC), và sửa nhầm key `'h2_system_features_config'` → `'system_features_config'` tại dòng 68.

### Tiêu chí nghiệm thu Đợt 2
- Bán đơn `100.000đ` giảm VIP `20.000đ` → `HOADON` lưu thực thu `80.000đ`, `NGUYENLIEU` giảm đúng BOM, `KHACHHANG` tăng đúng điểm, `/reports/sales` cộng đúng `80.000đ`.
- Hủy hóa đơn trên → hoàn lại đúng nguyên liệu BOM vào kho và hoàn lại điểm khách hàng.
- Gộp 2 đơn QR khác Size/Topping cùng bàn → giỏ POS hiển thị 2 dòng độc lập đúng giá và ghi chú.

---

## ĐỢT 3 (P0): LÀM SẠCH WEB DEMO, ĐỒNG NHẤT SỐ LIỆU & SỬA VỠ UI/UX

**Mục tiêu:** Chấm dứt mọi con số hardcode, mâu thuẫn giữa các màn hình, lỗi Network/UI khi Hội đồng ngồi chấm demo trực tiếp.

### Checklist công việc
- [x] **3.1.** Xóa toàn bộ chuỗi hardcode `"15 Bàn & QR"`, `"53 Món • 129 BOM"`, `"ERP ACID & BOM 100%"` tại `src/app/(dashboard)/dashboard/page.tsx` (dòng 346–395); hiển thị số liệu thật từ DB và đồng bộ số lượng phân hệ giữa Dashboard và Sidebar.
- [x] **3.2.** Bổ sung đầy đủ định mức BOM thật cho tối thiểu các món đồ uống chủ lực (40+ / 53 món trên DB đồ án) và sửa mâu thuẫn COGS (`383đ` vs `0đ / 100% lãi gộp`) tại `/menu/cauhinhnguyenlieu`.
- [x] **3.3.** Thống nhất 1 công thức tồn kho duy nhất cho 3 màn hình `/menu/nguyenlieu`, `/inventory/transactions`, `/inventory/stocktake`: bỏ cộng dồn khác đơn vị, sửa điều kiện cảnh báo "Sắp hết" (`ton <= canhBao && ton > 0`), tách bạch *Số lượng* vs *Giá trị VNĐ* trong `useInventoryTransactions.ts` (dòng 49–64), đối soát khớp dữ liệu `/inventory/suppliers`.
- [x] **3.4.** Sửa `src/app/(dashboard)/inventory/forecast/hooks/useForecast.ts` & `utils/formatters.ts`: tính tiêu thụ thật từ BOM bán hàng (`HOADONDETAIL × CAUHINH`) + Xuất kho, dùng `parseFlexibleDate`, lấy đơn giá nhập thật thay cho `DonGia: 45000`, bỏ hardcode mùa/thứ và lưu cài đặt vào `app_settings` thay vì `setTimeout(500)`.
- [x] **3.5.** Sửa lỗi toàn cục `POST /534cf5f08208ce01/view -> HTTP 400` (`src/app/layout.tsx` / `middleware.ts`).
- [x] **3.6.** Sửa vỡ header `/kitchen` ở `1440x900` (`src/app/(dashboard)/pos/components/kitchen/KitchenDisplay.tsx:1207`), dọn 12 đơn mẫu ngày `01/12`, kiểm soát polling `/api/print/dispatch?claim=1`.
- [x] **3.7.** Sửa validation & layout `/pos` và `/order/menu`: chặn số âm/0 và cập nhật lại tiền khi nhập số lượng trong drawer `Xem giỏ`; cảnh báo inline giá âm ở modal `Thêm sản phẩm`; sắp xếp nút nổi `Trợ lý AI` & ẩn `QABugReporter` trên `/order/*` để không che nút; sửa ảnh món `Bạc xỉu` & bổ sung ảnh `SP029–SP053`; đồng bộ giỏ hàng `Bàn 01`.
- [x] **3.8.** Sửa các lỗi UI chi tiết: responsive bảng `/menu/products` (xóa 1 toolbar bị lặp, chuẩn hóa `Ly`) và `/nhanvien` (sửa nút `Bỏ chọn tất cả` ở modal Thêm nhân viên); sửa cắt tab 5 `/receipt-settings`; sửa `Trang 0` → `Trang 1` ở `/orders`; sửa lồng 2 thẻ `<main>` ở `/user-guide`; sửa đơn vị `Hướng dương` (`Đĩa`) và ẩn nút dev `Đồng bộ DB Mẫu (Test)` trên `/reports/sales`; thay dữ liệu giả ở `/notifications` bằng cảnh báo thật.
- [x] **3.9.** Dọn sạch tài khoản QA rác trên DB đồ án (chỉ giữ 4 vai trò chuẩn), đồng bộ lại `KHACHHANG` với `HOADON`, tắt cơ chế tự "xào ngày" `shouldShiftDates` (`src/utils/authUtils.ts:298-387`) khi chạy dữ liệu thật.

### Tiêu chí nghiệm thu Đợt 3
- `0` lỗi Console và `0` lỗi Network `4xx/5xx` trên toàn bộ route khi kiểm tra bằng trình duyệt ở `1440x900` & `375x812`.
- Số bàn, số BOM, giá trị tồn kho, dự báo và doanh thu khớp 100% giữa mọi màn hình.

---

## ĐỢT 4 (P1): NÂNG CẤP NGHIỆP VỤ CỐT LÕI F&B & HỢP NHẤT KIẾN TRÚC

**Mục tiêu:** Đạt chuẩn nghiệp vụ vận hành quán trà sữa thực tế (Ca làm việc, Size/Topping/Voucher động) và làm sạch kiến trúc dự án.

### Checklist công việc
- [ ] **4.1.** Xây dựng module **Quản lý Ca làm việc & Đối soát Két tiền (`/shifts`)**: tạo bảng `CA_LAM_VIEC`, luồng Mở ca (tiền đầu ca) → gắn `shift_id` cho hóa đơn → Đóng ca (tổng hợp Tiền mặt / VietQR / Ghi nợ / Hủy đơn, nhập tiền kiểm đếm thực tế, tính chênh lệch thừa/thiếu két và khóa sổ).
- [ ] **4.2.** Đưa **Biến thể Size, Topping & Khuyến mãi (Voucher)** vào CSDL động (`PRODUCT_OPTIONS`, `VOUCHERS`), thay thế hoàn toàn hardcode `Size L (+5.000đ)` và `['Ăn vặt', 'Bánh ngọt']` trong `src/app/api/orders/route.ts` (dòng 113–125); xác thực & trừ lượt Voucher nguyên tử khi checkout.
- [ ] **4.3.** Hợp nhất toàn bộ Pages Router (`src/pages/api/kitchen/*`, `src/pages/api/payment/sepay-webhook.ts`) sang App Router (`src/app/api/...`), xóa hoàn toàn thư mục `src/pages/`.
- [ ] **4.4.** Dọn `package.json` (giữ 1 thư viện toast, 1 thư viện chart, bỏ trùng Tailwind v3/v4, bỏ gói `path` dư) và xóa file rác (`pos/page.txt`, `pos/hooks/usePOS.txt`, `a.pdf`, `b.pdf`, `migrate_to_supabase.js`, sắp xếp lại các bản `.docx` cũ).

### Tiêu chí nghiệm thu Đợt 4
- Thực hiện trơn tru vòng đời Mở ca → Bán hàng áp Voucher & Size/Topping từ DB → Đóng ca đối soát két tiền.
- Repo 100% App Router, `npm run lint` & `npm run build` sạch.

---

## ĐỢT 5 (P2 – TẠO KHÁC BIỆT): BẰNG CHỨNG THỰC NGHIỆM ĐỊNH LƯỢNG & KHAI THÁC DỮ LIỆU QUÁN THẬT

**Mục tiêu:** Tạo 5 điểm neo thực chiến giúp đồ án vượt trội so với các đồ án bán hàng CRUD thông thường.

### Checklist công việc
- [ ] **5.1.** Xây dựng báo cáo **Đối soát Thất thoát 3 Chiều (`3-Way Variance Control`)**: đối chiếu *Tiêu hao lý thuyết BOM* vs *Kiểm kê thực tế (`KIEMKEKHO`)* vs *Chênh lệch két tiền mặt (`CA_LAM_VIEC`)*, cảnh báo vượt ngưỡng thất thoát (> 5%).
- [ ] **5.2.** Viết lại `tests/unit/invoice-anti-loss-and-multitenant.test.ts` (bỏ phần mock Multi-Tenant giả) và xây dựng **Stress Test Concurrency + Security Regression Suite** chạy trực tiếp vào PostgreSQL Staging thật (bắn 20 request thanh toán/chuyển bàn song song → lưu log chứng minh `0` trùng bill, `0` sai kho, OCC `409` chuẩn).
- [ ] **5.3.** Sửa `tests/eval/ai-agent-benchmark.test.ts` khớp đúng tên bảng thật; mở rộng bộ đánh giá AI lên ~150 câu tiếng Việt đời thực, đo **Precision / Recall / F1**, tỷ lệ xử lý Tầng 1 Rule Engine vs Gemini, p50/p95 thật và lập bảng **Error Analysis** trung thực.
- [ ] **5.4.** Thu thập và ẩn danh hóa **Dữ liệu Pilot vận hành thực tế tại quán H2MilkTea (2–4 tuần)** (giờ cao điểm, tỷ lệ QR vs POS, thời gian pha chế KDS thực đo, hao hụt trước/sau BOM) + làm lại **Khảo sát SUS** lưu đầy đủ phiếu thô, Trung bình & Độ lệch chuẩn (SD).
- [ ] **5.5.** Chuẩn bị kịch bản demo trực tiếp **Offline-First Resilience** (tắt Wi-Fi giữa lúc thanh toán tại `/pos` → lưu queue → bật lại mạng đồng bộ nguyên tử bằng `idempotency_key` không trùng đơn).

---

## ĐỢT 6 (P0 – QUY CHUẨN HỌC THUẬT): ĐẠI TU & ĐỒNG BỘ 1-1 BÁO CÁO `.docx` THEO CHUẨN ĐATN UTT

**Mục tiêu:** Chỉnh sửa `DoAnTotNghiep_Ban_Nop_Chinh_Thuc_V2_TranVanTien.docx` đạt chuẩn trình bày UTT và khớp 100% sự thật kỹ thuật sau Đợt 1–5.

### Checklist công việc
- [ ] **6.1.** Sửa trang bìa thành **`BÁO CÁO ĐỒ ÁN TỐT NGHIỆP`**, tách rõ tên GVHD & Sinh viên (hết dính chữ `LÊ THỊ CHITRẦN VĂN TIẾN`), chỉnh đúng năm học/mốc thời gian ở Bảng 3.12 cho khớp với TLTK và ngày thực nghiệm.
- [ ] **6.2.** Bổ sung 4 phần đầu bắt buộc chuẩn UTT: **Lời cam đoan**, **Lời cảm ơn**, **Lời nói đầu**, **Danh mục các ký hiệu và chữ viết tắt**.
- [ ] **6.3.** Sửa Mục lục hiện đủ **`CHƯƠNG 1: TỔNG QUAN`**; chuyển **Danh mục hình ảnh** và **Danh mục bảng biểu** lên đầu báo cáo ngay sau Mục lục.
- [ ] **6.4.** Xóa sạch **55 dấu backtick Markdown** (`` `...` ``), thay **3 công thức `\approx`** thô bằng ký hiệu/Equation chuẩn; loại bỏ văn phong thổi phồng *"mùi AI"* (*"tuyệt đối"*, *"0% lỗi"*, *"độ tin cậy công nghiệp"*).
- [ ] **6.5.** Gỡ bỏ hoàn toàn các tuyên bố không có thật (`store_id` / bảng `stores` / Multi-Tenant SaaS — chuyển sang mục *Hướng phát triển tương lai*).
- [ ] **6.6.** Cập nhật lại **Hình 3.48 (ERD)**, **Từ điển dữ liệu (Bảng 3.27–3.41)**, **Bảng 2.1**, **Bảng 3.1**, **Bảng 3.10**, **Bảng 3.14 (RBAC)**, **Bảng 3.42 (REST API)** khớp 100% với code & schema SQL sau Đợt 1–4.
- [ ] **6.7.** Chụp lại ảnh màn hình giao diện sạch sau Đợt 3–4 (hết lỗi vỡ `/kitchen`, hết số hardcode), cập nhật **Bảng 4.2** đúng số test Vitest thực tế, thay **Bảng 4.4–4.6** bằng số liệu đo thật từ Đợt 5 kèm **Phụ lục dữ liệu thô** (SUS, AI Eval, Concurrency Log).

---

## NHẬT KÝ CẬP NHẬT TIẾN ĐỘ

| Ngày giờ | Đợt | Nội dung đã thực hiện & Kết quả kiểm chứng | Trạng thái |
| :--- | :---: | :--- | :--- |
| `2026-12-10` | Khởi tạo | Hoàn tất thẩm định Hội đồng UTT (`4.8/10`) tại `docs/AUDIT_HOI_DONG_PHAN_BIEN_UTT.md` và lập kế hoạch theo dõi 6 Đợt. | Khởi tạo |
| `2026-12-10` | **Đợt 1** | Hoàn tất triển khai 16/16 đầu việc (1.1–1.16) + vá bổ sung RBAC nhận diện `Chức vụ` (`ae0b2c2`) trên nhánh `exp/thesis-perfect`. Kiểm chứng đủ **3/3 cửa**: `npm run test` (`50/50` files, `387/387` tests PASS), `npm run build` sạch, đã chạy migration `202612100001_harden_rls.sql`, xóa trắng `DSNV.password`, cấp chuẩn quyền `bep`/`thungan` trên DB đồ án (`qhvgvoisewsssoouuinq`) và kiểm chứng trực tiếp 100% PASS trên `https://h2milktea-doan.vercel.app` (chưa đăng nhập `401`, cookie giả `307`/`401`, SePay HMAC `401`, QR Token `403`, Register `403`, Admin checkout chặn giá `<=0`/SL âm `400`, `/settingdata` hết lộ PIN `2026`, `bep` vào `/kitchen` `200` & bị chặn `/pos` `307` + `orders/decision`/`checkout` `403`, `thungan` vào `/pos` `200` & bị chặn quản trị + `DSNV` `403`, ẩn `Giá vốn` `DMHH`). | `[x]` Hoàn thành |
| `2026-12-10` | **Đợt 2** | Hoàn tất triển khai 9/9 đầu việc (2.1–2.9) trên nhánh `exp/thesis-perfect` (`dd80008`): migration + rollback `202612100002_phase2_schema_acid_bom.sql` (6 Khóa ngoại FK sau khi dọn mồ côi, `created_at TIMESTAMPTZ` + index & backfill, `"Số lượng tồn"`/`"Đơn giá nhập gần nhất"` trên `NGUYENLIEU`, bảng sổ cái `KHO_LEDGER`, tách `"Tạm tính"` vs `"Tổng tiền"` thực thu trên `HOADON`, nâng cấp RPC `pos_pay_order` trừ kho BOM `FOR UPDATE` + tích điểm KH + đồng bộ `pos_orders`, tạo mới RPC `pos_cancel_invoice` hoàn kho BOM & hoàn điểm KH); API `POST /api/pos/invoices/cancel` nối `/orders`; gỡ cập nhật `KHACHHANG` rời rạc client ở `usePOS.ts`; sửa `useReportData.ts` (doanh thu thuần, tách `'Ghi nợ'` sang `receivables`, COGS & lợi nhuận gộp); sửa gộp đơn QR ở `decision/route.ts` (`getLineItemKey()` + OCC `.eq('version')` + key `'system_features_config'`). Đạt đủ **3/3 cửa kiểm chứng**: `npm run test` (`51/51` files, `393/393` tests PASS), `npm run build` sạch, đã chạy migration trên DB đồ án (`qhvgvoisewsssoouuinq`) và nghiệm thu trực tiếp 100% PASS trên `https://h2milktea-doan.vercel.app`. | `[x]` Hoàn thành |
| `2026-12-10` | **Đợt 3** | Hoàn tất triển khai 9/9 đầu việc (3.1–3.9) trên nhánh `exp/thesis-perfect`: xóa toàn bộ chuỗi hardcode tại `dashboard/page.tsx` hiển thị số liệu thật từ DB; tạo module tồn kho thống nhất `src/lib/inventory/stockValuation.ts` (bỏ cộng dồn khác đơn vị, sửa cảnh báo Sắp hết `ton > 0 && ton <= canhBao`, tách bạch số lượng & giá trị VNĐ); sửa COGS tại `cauhinhnguyenlieu/page.tsx` ưu tiên `Đơn giá nhập gần nhất` + fallback `DMHH.Giá vốn`; nâng cấp `useForecast.ts` & `formatters.ts` tính tiêu thụ thật từ BOM + Xuất kho bằng `parseFlexibleDate`, đơn giá thật, bỏ hardcode mùa/thứ & lưu cài đặt thật; tắt `<Analytics />` mặc định & loại `_vercel` ở `middleware.ts` để triệt tiêu lỗi `POST /534cf5f08208ce01/view -> 400`; sửa vỡ header `/kitchen` & giới hạn polling `/api/print/dispatch?claim=1`; gỡ `QABugReporter` khỏi `/order/*` & chặn số lượng âm/0 ở `CartSidebar.tsx`; sửa `Trang 0` → `Trang 1` ở `/orders`, sửa cắt tab 5 ở `/receipt-settings`, bỏ `<main>` lồng nhau ở `/user-guide`, ẩn nút dev `Đồng bộ DB Mẫu (Test)` ở `/reports/sales`, xóa 5 thông báo giả ở `notificationStore.ts`, tắt `shouldShiftDates` ở `authUtils.ts`; tạo SQL `202612100003_phase3_clean_demo_data_and_bom.sql` dọn tài khoản QA, đơn bếp cũ, chuẩn hóa đơn vị, phủ BOM & đồng bộ `KHACHHANG`; bổ sung `tests/unit/phase3-demo-polish-inventory.test.ts`. | `[x]` Hoàn thành |

# BIÊN BẢN THẨM ĐỊNH, PHẢN BIỆN & CHẤM ĐIỂM ĐỒ ÁN TỐT NGHIỆP (CHUẨN HỘI ĐỒNG KHOA CNTT – UTT)

**Đề tài:** Xây dựng ứng dụng quản lý bán hàng cho cửa hàng H2 MilkTea (`H2MilkTea POS`)  
**Sinh viên thực hiện:** Trần Văn Tiến — MSV: `74DCHT22275` — Lớp: `74DCHT22`  
**Đối tượng thẩm định:**
1. **Ứng dụng triển khai thực tế:** `https://h2milktea-doan.vercel.app` (kiểm thử trực tiếp đa vai trò: Chưa đăng nhập, `admin`, `audit_thungan_utt`, `audit_phache_utt`, Khách QR).
2. **Mã nguồn & CSDL:** Nhánh `exp/thesis-perfect` trong workspace `d:\Documents\H2MilkTea` (kèm uncommitted diff hiện hành).
3. **Báo cáo ĐATN chính thức:** `DoAnTotNghiep_Ban_Nop_Chinh_Thuc_V2_TranVanTien.docx` (`41.225` từ, `61` bảng, `66` media).

**Hội đồng Phản biện (3 Giám khảo độc lập):**
- **Giám khảo 1 (Nghiệp vụ F&B & Cơ sở dữ liệu):** Thẩm định chuẩn hóa ERD, toàn vẹn dữ liệu, BOM/kho, giá vốn, doanh thu, ca làm việc, khuyến mãi.
- **Giám khảo 2 (Kiến trúc, Bảo mật & Vận hành thực tế):** Thẩm định Next.js/API/Supabase, xác thực & phân quyền RBAC/RLS, giao dịch đồng thời, validation, network/console và UI/UX thực chiến.
- **Giám khảo 3 (Học thuật & Quy chuẩn ĐATN UTT):** Thẩm định đối chiếu 1-1 giữa file `.docx` với code & web thật, sơ đồ thiết kế, quy chuẩn trình bày UTT, văn phong và tính trung thực của số liệu thực nghiệm.

> **KẾT LUẬN TỔNG QUÁT TẠM THỜI CỦA HỘI ĐỒNG:**  
> **Điểm tổng dự kiến hiện tại: `4.8 / 10` (Mức: KHÔNG ĐẠT CHUẨN BẢO VỆ NẾU NỘP NGAY / NGUY CƠ RỚT HOẶC BỊ ĐÌNH CHỈ SỬA GẤP).**  
> Dự án mắc đồng thời **3 nhóm lỗi tử huyệt**: (1) Lỗ hổng bảo mật nghiêm trọng cấp độ *Critical* cho phép giả mạo quyền Admin hoặc đọc dữ liệu kinh doanh/IP công khai không cần đăng nhập; (2) Mất toàn vẹn dữ liệu & sai lệch công thức kế toán/kho nghiêm trọng (`0` Foreign Keys, BOM chết im lặng, sai công thức doanh thu, 3 màn hình kho báo 3 con số khác nhau, trang Dự báo toàn số `0`); (3) Báo cáo `.docx` thiếu trung thực kỹ thuật (vẽ `store_id`/Multi-Tenant và `FK`/`TIMESTAMPTZ` không có thật trong SQL, dẫn file mock tự kiểm chứng, thiếu 4 mục đầu quy chuẩn UTT và dính 55 dấu backtick Markdown).

---

## GIAI ĐOẠN 1: KẾT QUẢ KIỂM TRA THỰC TẾ TRÊN WEB (`https://h2milktea-doan.vercel.app`)

Quá trình kiểm tra trực tiếp trên `Desktop 1440x900` và `Mobile 375x812` ghi nhận các bằng chứng cụ thể sau:

### 1.1. Trạng thái Chưa đăng nhập (Unauthenticated) & Lộ API Công khai
- **Truy cập trực tiếp Route giao diện khi chưa đăng nhập:**
  - Các route `/pos`, `/dashboard`, `/inventory`, `/reports`, `/kitchen`, `/menu` bị redirect về `/login?returnUrl=...` (riêng `/orders` trả HTTP `200` shell trước rồi client guard mới đẩy về `/login`).
  - Các route `/admin`, `/staff`, `/barista`, `/kds`, `/qr` trả về `404`.
  - `/order` và `/order/menu?table=B001` mở công khai (HTTP `200`) cho khách QR.
- **Kiểm tra trực tiếp các API công khai khi KHÔNG có phiên đăng nhập (Phần 1A):**
  - `GET https://h2milktea-doan.vercel.app/api/db?table=HOADON` → **HTTP `200`**, trả công khai **13 hóa đơn** (`success: true`).
  - `GET https://h2milktea-doan.vercel.app/api/db?table=KHACHHANG` → **HTTP `200`**, trả công khai **11 hồ sơ khách hàng**.
  - `GET https://h2milktea-doan.vercel.app/api/db?table=DSNV` → **HTTP `200`**, trả công khai **16 nhân viên** (đã lọc bỏ cột `password`).
  - `GET https://h2milktea-doan.vercel.app/api/auth/session?action=list` → **HTTP `200`**, trả công khai **19 tài khoản** kèm **38 bản ghi `sessionHistory`** chứa địa chỉ IP, tên thiết bị và `userAgent`.

### 1.2. Kết quả Kiểm thử Phân quyền Thực tế Đa Vai Trò (Multi-Actor RBAC Test)
Hội đồng đã dùng tài khoản `admin` tạo tạm 2 tài khoản tại `/nhanvien` (`audit_thungan_utt` — Thu ngân chỉ cấp 3 quyền: `POS Bán hàng`, `Đơn hàng`, `Bàn`; `audit_phache_utt` — Pha chế chỉ cấp 1 quyền: `Màn hình Bếp / Pha chế`), kiểm tra hành vi truy cập trái phép và đã xóa sạch cả 2 tài khoản sau khi kiểm thử (tổng nhân sự trở về đúng `16`):

| Tài khoản test | Quyền được cấp trên `/nhanvien` | Giao diện `/dashboard` & Sidebar | Kết quả gõ trực tiếp URL trang nhạy cảm | Phản hồi API phía Server |
| :--- | :--- | :--- | :--- | :--- |
| `audit_thungan_utt` (`Nhân viên`) | Chỉ 3 quyền (`POS Bán hàng`, `Đơn hàng`, `Bàn`) | Chỉ hiện 3 mục | **MỞ ĐƯỢC HTTP `200` toàn bộ:** `/reports/sales` (xem trọn doanh thu `322.000 ₫`), `/reports/comprehensive`, `/nhanvien` (xem 18 nhân sự), `/settingdata`, `/settings/ai` (chế độ chỉ xem, nút bị `disabled`) | `GET /api/ai/audit` và `GET /api/support/feedback` trả **HTTP `403`**. |
| `audit_phache_utt` (`Nhân viên`) | Chỉ 1 quyền (`Màn hình Bếp / Pha chế`) | Chỉ hiện 1 mục | **MỞ ĐƯỢC HTTP `200` toàn bộ:** `/kitchen`, **`/pos`** (mở trọn quầy POS 53 món), **`/reports/sales`** (`322.000 ₫`), **`/nhanvien`**, **`/settingdata`** | Không có lớp chặn UI hoặc Middleware theo `Quyền View` / `Role`. |

- **Lỗi UI phát hiện ngay khi cấp quyền tại `/nhanvien`:** Trong modal **Thêm nhân viên**, nút `Bỏ chọn tất cả` tại phần Quyền xem không bỏ chọn được 8 quyền mặc định; phải tạo xong rồi mở lại menu dòng → `Quyền View` mới bỏ chọn được.

### 1.3. Lỗi Console / Network Ghi nhận Toàn cục
- **Lỗi HTTP 400 lặp liên tục:** Trên hầu hết các trang sau đăng nhập và cả trang công khai `/order/menu?table=B001`, trình duyệt gửi `POST https://h2milktea-doan.vercel.app/534cf5f08208ce01/view` và liên tục nhận về **HTTP `400`** (lỗi tích hợp tracking/analytics endpoint).
- **Polling dày đặc trên `/kitchen`:** Liên tục gọi `GET /api/print/dispatch?claim=1`.

### 1.4. Bảng Đối chiếu Mâu thuẫn Số liệu Trực tiếp giữa các Màn hình Web Live

| Hạng mục | Số liệu Màn hình A | Số liệu Màn hình B / C | Bằng chứng & Nhận định |
| :--- | :--- | :--- | :--- |
| **Số lượng Bàn phục vụ** | `/dashboard`: **`15 Bàn & QR`** | `/tables`: **`24 bàn`** (`17 Quầy, 2 Phòng hát, 4 Vườn, 1 Mang về`)<br>`/order`: **`23 bàn`** | Thẻ trên `/dashboard` hardcode tĩnh chuỗi `"15 Bàn & QR"` (`dashboard/page.tsx:367`). |
| **Định mức BOM** | `/dashboard`: **`53 Món • 129 BOM`** & badge **`ERP ACID & BOM 100%`** | `/menu/cauhinhnguyenlieu`: **`3/53 món`** (`4` dòng `CFG001–004`), cảnh báo **`50/53 món chưa cấu hình BOM`** | `/dashboard` hardcode `"53 Món • 129 BOM"` (`dashboard/page.tsx:389`) trái ngược hoàn toàn với dữ liệu thật. |
| **Giá vốn COGS (trên cùng 1 trang)** | `/menu/cauhinhnguyenlieu` (bảng trên): **`Giá vốn TB: 383 ₫`** (`450₫`, `575₫`, `125₫`) | `/menu/cauhinhnguyenlieu` (khối `ERP Costing` ngay bên dưới): **`Giá vốn TB/ly: 0đ \| Lãi gộp TB/ly: +31.667đ \| Tỷ suất lãi gộp TB: 100%`** | Công thức tính ở hai khối trên cùng một màn hình tự đá nhau. |
| **Tổng Giá trị Tồn kho (lệch 3 nơi)** | `/menu/nguyenlieu`: **`4.070.775 VNĐ`** | `/inventory/transactions`: **`4.300.000 ₫`**<br>`/inventory/stocktake`: **`15.000.000đ`** | 3 màn hình kho báo 3 con số hoàn toàn khác nhau; `/menu/nguyenlieu` cộng dồn `89,87` của các đơn vị không đồng nhất (`Kg + Hộp 1L + Chai 750ml + Túi 100g`); `Syrup Caramel` tồn `10 > ngưỡng 2` vẫn báo Sắp hết; `Cà phê hạt Robusta` nhập `50`, bán `0,08` nhưng tồn `44,92` (mất dấu `5 Kg`). |
| **Trang Giao dịch Kho** | `/inventory/transactions`: Tổng tiền nhập **`4.300.000 ₫`** | Ô **`Số lượng đã nhập kho`** & **`Số lượng hiện tại`** đều hiển thị **`4.300.000`** | Nhầm lẫn nghiêm trọng giữa **tiền VNĐ** và **số lượng hàng hóa**. |
| **Dự báo Nhu cầu Kho** | `/inventory/forecast`: Bảng `1.560` dòng (`52 NVL × 30 ngày`) toàn bộ bằng **`0.00` / `0 ₫` / `0.0%`** | Khối *Phân tích Theo mùa* & *Khuyến nghị* ngay bên dưới: **`Mùa hè 38%`**, **`Tổng nhu cầu 475`**, **`Robusta +15%`** | Bảng tính thật ra toàn `0` vì chỉ đọc `NHAPXUATKHO` 30 ngày gần nhất (3 phiếu mẫu nằm từ `08/2025`), còn biểu đồ/nhận định lại hiển thị số hardcode giả. |
| **Nhà cung cấp vs Phiếu nhập** | `/inventory/suppliers`: NCC `ABC` ghi **`4.300.000 ₫ / 2 đơn`** (`ABC + XYZ + DEF = 7.300.000 ₫`) | `/inventory/transactions`: Tổng nhập toàn kho là `4.300.000 ₫` (trong đó `GD001` là `2.500.000 ₫`, `GD003` là `1.800.000 ₫`) | Số liệu NCC không đối soát với bảng phiếu nhập kho. |
| **Khách hàng vs Hóa đơn** | `/orders`: `13` hóa đơn, Tổng doanh thu **`1.270.900 ₫`**, toàn bộ là **`Khách lẻ`** | `/khachhang`: `11` khách hàng (`3 VIP, 2 Kim cương`), Tổng chi tiêu **`150.500.000 ₫`** | Dữ liệu CRM mẫu (`06/2025`) lệch **118 lần** so với doanh thu thực trên hệ thống và không liên kết với `HOADON`. |
| **Số lượng phân hệ** | `/dashboard`: **`21 phân hệ`** | Sidebar trái: **`28 ứng dụng`** | Đếm không đồng nhất giữa Dashboard và Sidebar. |
| **Vai trò Nhân sự** | `/nhanvien`: Bộ lọc có 3 nhóm (`Admin: 4`, `Giám đốc: 0`, `Nhân viên: 8`, **4 tài khoản trống `Phân quyền`**) | `/settings/features`: Mô tả **4 vai trò** (`Admin`, `Quản lý`, `Thu ngân`, `Pha chế`) | `/nhanvien` đang chứa nhiều tài khoản rác test/staging (`qa_subagent_1..3`, `test_admin`, `test_thungan`, `test_quanly`, `test_phache`, `test_thukho`, `android`, `ios`, `linux`), 4 tài khoản `test_*` bị bỏ trống cột `Phân quyền`. |
| **Giỏ hàng Bàn 01 (POS vs QR)** | `/pos`: `Bàn 01` trống (`0` món) | `/order/menu?table=B001`: Đã có sẵn **`1` món (`Trà sữa trân châu trắng` — `40.000đ`)** | Trạng thái giỏ hàng QR và POS không đồng bộ hoặc còn rác `localStorage`/session cũ. |

### 1.5. Lỗi Giao diện (UI/UX) & Validation Quan sát được trên Web
- **Vỡ bố cục `/kitchen` ở Desktop `1440x900`:** Tiêu đề `Màn Hình Nhà Bếp & Quầy Pha Chế (KDS)` bị bóp hẹp rớt thành **8 dòng dọc**; nút `Demo / Thử nghiệm` và pill lọc (`🥐 Bếp bánh`, `📋 Gom món tổng hợp (23)`) bị tràn/cắt mất mép phải; 12 đơn tồn từ `01/12` (bao gồm `#EMO101–103`) đều gắn nhãn `GẤP`.
- **Tràn ngang & lặp UI tại `/menu/products` và `/nhanvien`:** Bảng dữ liệu bị tràn khỏi khung nhìn `1440px` (che khuất cột `Đơn giá`, `Trạng thái`, `Phân quyền`); `/menu/products` lặp 2 thanh công cụ chứa các nút giống hệt nhau; đơn vị tính không chuẩn hóa (`Ly` vs `ly`).
- **Lộ thông tin nhạy cảm & nút Dev trên Production:**
  - `/settingdata` **hiển thị công khai mã PIN bảo vệ `2026`** ngay trên giao diện người dùng.
  - `/reports/sales` lộ nút **`Đồng bộ DB Mẫu (Test)`**; đơn vị món `Hướng dương` hiển thị sai thành `5 ly` thay vì `Đĩa`.
  - `/notifications` chứa thông báo mẫu hardcode (`"Bột sữa"` không tồn tại trong 52 NVL).
- **Lỗi hiển thị `/order/menu?table=B001` & `/pos`:**
  - Món **`Bạc xỉu`** (nhóm Cà phê) hiển thị **nhầm ảnh nước ép dưa hấu**; các món `SP029–SP053` thiếu ảnh thật.
  - Hai nút nổi `Trợ lý AI H2` & `Mở Báo lỗi QA` đè lên nút thao tác card món trên `/pos` và đè lên nút `AI tư vấn` trên `/order/menu`; thanh nổi `Xem giỏ hàng` che món cuối danh sách.
  - Mobile `375x812` trên `/pos` bị cắt các badge đầu trang (`ERP Data Sync...`, `Bàn 01 Đổi`).
  - `/receipt-settings` cắt tab thứ 5 (`Trạm In & In Từ Xa`) ở `1440x900`; `/user-guide` lồng 2 thẻ `<main>`.
- **Thiếu Validation nhập liệu:**
  - Trong drawer `Xem giỏ` tại `/pos`: nhập số lượng `-2` hoặc `2` trực tiếp vào ô input không bị chặn số âm và **không tự cập nhật thành tiền** (`20.000 đ x 1`).
  - Trong modal `Thêm sản phẩm` (`/menu/products`): nhập `-5000` vào ô `Giá vốn` / `Đơn giá bán *` vẫn giữ nguyên giá trị âm trên input mà không hiện cảnh báo inline.

---

## GIAI ĐOẠN 2: PHẪU THUẬT MÃ NGUỒN, CƠ SỞ DỮ LIỆU & BẢO MẬT

### 2.1. Góc nhìn Giám khảo 1: Nghiệp vụ F&B & Thiết kế Cơ sở dữ liệu

1. **CSDL không có bất kỳ Khóa ngoại (Foreign Key) nào trên 11 bảng nghiệp vụ cốt lõi (`supabase/staging_schema_init.sql:6-183`):**
   - Toàn bộ 11 bảng (`DMHH`, `DSBAN`, `DSNV`, `HOADON`, `HOADONDETAIL`, `KHACHHANG`, `NGUYENLIEU`, `CAUHINH`, `KIEMKEKHO`, `NHACUNGCAP`, `NHAPXUATKHO`) không khai báo một ràng buộc `REFERENCES` nào.
   - Hệ quả tất yếu: Dữ liệu mồ côi tự sinh, buộc tác giả phải viết nút dọn rác thủ công `auto_fix_health` trong `src/app/api/db/manage/route.ts:472-555` để xóa `CAUHINH` và `HOADONDETAIL` mồ côi.
2. **Di sản AppSheet / Google Sheets & Vi phạm chuẩn hóa 1NF/2NF/3NF (`supabase/staging_schema_init.sql`):**
   - Tồn tại cột `_RowNumber` kiểu `text` ở 8 bảng; tên cột chứa lỗi chính tả & dấu cách kép (`"Trạng thái sự dụng bàn"` ở dòng 65, `"Lịch sử  bàn"` với 2 khoảng trắng ở dòng 28).
   - **100% cột ngày giờ ở bảng nghiệp vụ lưu kiểu `TEXT`** (`HOADON."Ngày"`, `NHAPXUATKHO."NgayGiaoDich"`, `KIEMKEKHO."NgayKiemKe"`, `KHACHHANG."Ngày tạo"`), không thể đánh index thời gian hay `ORDER BY`/`GROUP BY` chuẩn SQL, phải ghép bộ parser thủ công `parseFlexibleDate` dễ sai lệch `DD/MM` vs `MM/DD`.
   - `HOADON."Hóa đơn chi tiết"` khai báo kiểu `jsonb` (`staging_schema_init.sql:67`) nhưng `src/app/api/pos/checkout/route.ts:282` lại ghi chuỗi `"ID1 , ID2"` phân cách dấu phẩy; đồng thời lặp cả chi tiết ở `HOADONDETAIL` lẫn `HOADON`.
   - `CAUHINH` lưu dư thừa `"Tên sản phẩm"`, `"Tên nguyên liệu"`, `"Đơn vị gốc"` (vi phạm 2NF/3NF). `NHAPXUATKHO` và `KIEMKEKHO` nhồi toàn bộ chi tiết dòng vào một cột `ChiTiet jsonb` thay vì tách bảng `NHAPXUATKHO_DETAIL` / `KIEMKEKHO_DETAIL`, khiến SQL không thể `SUM` hoặc truy vấn lịch sử giá nhập theo từng nguyên liệu.
3. **Cơ chế BOM & Trừ kho "chết im lặng" (Silent Dead Logic):**
   - Bảng `NGUYENLIEU` (`staging_schema_init.sql:107-116`) **không có cột `"Số lượng tồn"`**.
   - Vì vậy, đoạn code trừ kho fallback trong `src/app/api/pos/checkout/route.ts:352,463` (`Object.prototype.hasOwnProperty.call(mat, 'Số lượng tồn')`) **không bao giờ thực thi** trên schema chuẩn; chưa kể dù có cột này, việc `read -> calculate -> update` trong vòng `for` ở dòng 461–472 **không atomic** (gây race condition mất cập nhật khi 2 máy bán cùng lúc).
   - Hàm RPC nguyên tử `public.pos_pay_order` (`supabase/migrations/202610180004_pos_core_rpc.sql:11-176`) **hoàn toàn không trừ kho BOM**, **không cộng điểm/nâng hạng `KHACHHANG`**, **không đối chiếu giá `DMHH`**, và **không cập nhật `order_status = 'completed'`, `kitchen_status = 'served'`** trên `pos_orders` (chỉ sửa `payment_status = 'paid'`, khiến đơn vẫn treo trên bếp KDS nếu đi nhánh RPC thành công!).
4. **Sai lệch Công thức Doanh thu & Kế toán toàn hệ thống:**
   - `src/app/(dashboard)/pos/hooks/usePOS.ts:1280` gửi `'Tổng tiền': resolvedSubtotal` (tổng trước giảm giá và chưa cộng VAT) và `checkout/route.ts:271` lưu nguyên giá trị này vào `HOADON."Tổng tiền"`.
   - Trong khi đó, `src/hooks/useReportData.ts:254` lại cộng trực tiếp `HOADON['Tổng tiền']` làm **Doanh thu thuần**, bỏ qua `Giảm giá` và `VAT`; đồng thời hàm `isPaidStatus` (`useReportData.ts:168-171`) **cộng cả hóa đơn `'Ghi nợ'` và `'Nợ một phần'` vào doanh thu đã thu**.
   - Khi hủy hóa đơn (`src/app/api/db/route.ts:355-372`), hệ thống chỉ đổi `HOADON."Trạng thái" = 'Đã hủy'`, **không hoàn kho nguyên liệu BOM** và **không trừ lại điểm tích lũy / tổng chi tiêu của khách hàng**.
5. **Tích điểm thành viên & Chiết khấu chạy 100% phía Client:**
   - `usePOS.ts:1185-1223` tự tính điểm và gọi `POST /api/db` (`KHACHHANG`) sau khi `checkout` hoàn tất → mất tính nguyên tử (ACID), có thể sai lệch nếu client mất mạng giữa chừng hoặc 2 quầy cập nhật cùng một khách hàng.
6. **Bug Gộp đơn QR làm mất Size/Đường/Đá/Topping & mất doanh thu:**
   - `src/app/api/pos/orders/decision/route.ts:125-145`: Khi nhận đơn QR vào giỏ bàn có sẵn, code chỉ khớp món theo `m.id === newItem.id || m.name === newItem.name` rồi cộng dồn số lượng → **mất hoàn toàn cấu hình Size/Đường/Đá/Topping và chênh lệch giá của ly thêm sau**, đồng thời ghi đè `pos_cart_drafts` mà **không kiểm tra `version` (phá hủy OCC)**.
   - Tại dòng 76–78 cùng file, lựa chọn `dismiss` hoặc `complete` gán `payment_status = 'paid'` trên `pos_orders` nhưng không hề tạo hóa đơn `HOADON`.
7. **Thiếu các nghiệp vụ F&B cốt lõi cho quán trà sữa thực tế:**
   - Không có bảng và luồng **Quản lý Ca làm việc (Shift Management: Mở ca, Quỹ tiền đầu ca, Kết ca & Đối soát tiền mặt két thu ngân)**.
   - Không có bảng quản trị **Topping / Biến thể Size / Mã khuyến mãi (Voucher)**: `src/app/api/orders/route.ts:113-125` hardcode cứng `Size L = +5.000đ` và danh sách đồ ăn `['Ăn vặt', 'Bánh ngọt']`.
8. **Lỗi Nghiệp vụ Kho, Dự báo & "Xào ngày" dữ liệu Demo:**
   - `src/app/(dashboard)/inventory/transactions/hooks/useInventoryTransactions.ts:49-64`: Cộng tổng tiền VNĐ (`TongTien`) gán vào biến `tonKho` và `giaTriTonKho`.
   - `src/app/(dashboard)/inventory/forecast/hooks/useForecast.ts:56-70,192-200`: Không tính tiêu hao thực tế từ bán hàng (`HOADONDETAIL × CAUHINH`), so sánh ngày bằng chuỗi `toLocaleDateString('vi-VN')` dễ lệch `01/` vs `1/`, và hàm `updateForecastSettings` là dummy `setTimeout(500)`.
   - `src/app/(dashboard)/inventory/forecast/utils/formatters.ts:89-157`: Hardcode `DonGia: 45000` VNĐ cho mọi nguyên liệu và hardcode hệ số mùa vụ/thứ trong tuần.
   - `src/utils/authUtils.ts:298-387` (`shouldShiftDates`): Tự động dịch chuyển ngày của hóa đơn/nhập xuất/kiểm kê cũ (>10 ngày) sang 20 ngày gần nhất và kỳ trước để làm đẹp biểu đồ tăng trưởng khi thiếu dữ liệu mới.

### 2.2. Góc nhìn Giám khảo 2: Kiến trúc, Bảo mật & Thực tế Vận hành

1. **[CRITICAL] Auth Bypass → Chiếm quyền Admin toàn hệ thống (`src/lib/supabase/server.ts:148-175`):**
   - Khi Supabase session không có hoặc hết hạn (`user === null`), hàm `getAuthenticatedStaff()` rơi xuống nhánh fallback: chỉ cần request gửi cookie không chữ ký `staffUser={"username":"admin"}` (hoặc bất kỳ giá trị nào trong `authToken`), server tự cấp quyền nhân viên/Admin mà **không xác thực mật khẩu hay chữ ký JWT**.
   - Kết hợp với `POST /api/db/manage` (cho phép `selective_clear` xóa sạch bảng trên DB), kẻ tấn công từ xa có thể xóa toàn bộ dữ liệu sản xuất chỉ bằng 1 lệnh `curl` kèm cookie giả.
2. **[CRITICAL] Lộ công khai toàn bộ CSDL qua `GET /api/db` (`src/app/api/db/route.ts:139-172`):**
   - Route `GET` không gọi `getAuthenticatedStaff()`, sử dụng trực tiếp `createAdminSupabaseClient()` (`SUPABASE_SERVICE_ROLE_KEY`) vượt qua mọi RLS để trả công khai 11 bảng (`HOADON`, `HOADONDETAIL`, `KHACHHANG`, `DSNV`, `DMHH` gồm cả `Giá vốn`, `NHAPXUATKHO`, `KIEMKEKHO`, `NHACUNGCAP`...). Đã kiểm chứng trả HTTP `200` trên web live.
3. **[CRITICAL] Lộ danh sách phiên/IP & Remote Logout DoS không cần đăng nhập (`src/app/api/auth/session/route.ts:175-595`):**
   - Cả 3 method `GET ?action=list`, `POST`, và `DELETE` **hoàn toàn không kiểm tra xác thực hay vai trò Admin**. Ai cũng có thể xem danh sách tài khoản, IP, thiết bị của toàn quán (đã xác nhận HTTP `200` trên web live với 19 tài khoản & 38 session) và gửi `DELETE` ép đăng xuất Admin/Thu ngân giữa lúc bán hàng.
4. **[CRITICAL] Chuỗi Tấn công Chiếm quyền Admin qua Public Register + Plaintext Password + RLS hở:**
   - `src/app/api/auth/register/route.ts:4-120`: Cho phép bất kỳ ai ngoài Internet tự đăng ký làm `Nhân viên` (được cấp sẵn quyền POS, Đơn hàng, KDS, Sản phẩm, Khách hàng) không cần duyệt, không rate-limit/CAPTCHA.
   - `register/route.ts:108`, `create-user/route.ts:30`, `change-password/route.ts:126`, `forgot-password/route.ts:688`: Lưu trực tiếp **mật khẩu dạng plaintext** vào cột `DSNV.password`; `src/data/DSNV.json:1-36` commit sẵn mật khẩu plaintext (`maillo: 123123`, `admin: admin`) lên Git.
   - `supabase/staging_schema_init.sql:262-288`: Chính sách RLS cho phép mọi user `authenticated` (`SELECT`) toàn bộ `DSNV` (gồm cột `password`) và toàn bộ `app_settings` — trong khi `forgot-password/route.ts:504` lại lưu **mã OTP 6 số (sinh bằng `Math.random()`, không giới hạn số lần nhập sai)** ở dạng plaintext vào chính bảng `app_settings` (`auth_password_reset_otps`)! Kẻ tấn công chỉ cần tự đăng ký 1 tài khoản → kích hoạt quên mật khẩu của `admin` → đọc OTP từ `app_settings` → đổi mật khẩu `admin`.
   - `git diff src/app/api/auth/create-user/route.ts`: Bản vá kiểm tra 401/403 cho `/api/auth/create-user` mới nằm ở working tree chưa commit/deploy, nghĩa là bản đang chạy trên `https://h2milktea-doan.vercel.app` còn hở endpoint tạo user Admin.
5. **[CRITICAL] Client-Side Price Tampering & Thiếu RBAC Backend/Frontend:**
   - `src/app/api/pos/checkout/route.ts:102-129,244-260`: Tin tuyệt đối `price`, `quantity`, `totalAmount` gửi từ client; không đối chiếu lại `DMHH` và không chặn giá âm / số lượng âm hoặc `0`.
   - `src/app/api/db/route.ts:195-225`: Chỉ kiểm tra role cho `DSNV` và `HOADON (delete)`. Nhân viên thường vẫn gửi `POST /api/db` để **`update` `HOADON`**, **sửa giá `DMHH`**, **xóa `HOADONDETAIL`, `KHACHHANG`, `NHAPXUATKHO`**.
   - `src/app/api/pos/orders/decision/route.ts`: Không kiểm tra role (nhân viên Bếp vẫn duyệt/hủy đơn QR được).
   - `src/middleware.ts:31-39,113-159`: Bỏ qua toàn bộ `/api/*`, chỉ kiểm tra cookie `authToken` có rỗng hay không (không verify chữ ký/session, không kiểm tra RBAC), khiến mọi tài khoản `Nhân viên` đều vào thẳng được `/reports/*`, `/nhanvien`, `/settingdata`, `/pos` qua URL như đã kiểm chứng ở Phần 1C. Ngoài ra `validRoutes` (`middleware.ts:84-88,100`) khai báo 6 route chết không có `page.tsx`.
6. **[CRITICAL] Lỗ hổng SePay Webhook & Vô hiệu hóa QR Token:**
   - `src/pages/api/payment/sepay-webhook.ts:38,55-65,125-163`: Không kiểm tra `transferAmount >= inv['Tổng tiền']` (chuyển `1.000đ` vẫn chốt đơn `'Đã thanh toán'`); nếu thiếu biến môi trường `SEPAY_API_KEY` thì webhook mở toang; Idempotency Guard chỉ dùng `Set` trong RAM (vô hiệu trên Vercel Serverless nhiều instance); dòng 153–162 update `pos_orders` theo `table_id` mà **không lọc `payment_status = 'unpaid'`**, ghi đè `payment_method` của toàn bộ lịch sử đơn cũ của bàn.
   - `src/app/api/orders/route.ts:81-91`: Bỏ qua lỗi kiểm tra chữ ký HMAC `verifyTableQrToken()` kể cả khi `FEATURE_QR_TOKEN === 'true'`, chỉ `console.warn` rồi cho tạo đơn bình thường.
7. **Nợ kỹ thuật Kiến trúc & Vệ sinh mã nguồn:**
   - Trộn lẫn 2 router: App Router (`src/app/api/*`) và Pages Router (`src/pages/api/kitchen/*`, `src/pages/api/payment/sepay-webhook.ts`).
   - `package.json` phình to và trùng lặp: 3 thư viện toast (`react-hot-toast`, `react-toastify`, `sonner`), 2 thư viện chart (`chart.js`, `recharts`), cài cả `tailwindcss@3.4.17` lẫn `@tailwindcss/postcss@4.0.0`, cài gói `path` dư thừa.
   - Bug logic đọc nhầm key & property: `settings/features/route.ts:14` ghi key `'system_features_config'`, trong khi `decision/route.ts:68` đọc `'h2_system_features_config'`; `api/db/manage/route.ts:241` và `api/backup/restore/route.ts:26` đọc `staff.username` ở top-level (luôn `undefined` vì `getAuthenticatedStaff` đặt ở `staff.user_metadata.username`).
   - Tồn đọng nhiều file rác trong repo: `src/app/(dashboard)/pos/page.txt`, `src/app/(dashboard)/pos/hooks/usePOS.txt`, 5 file `.docx`, `a.pdf`, `b.pdf`, `migrate_to_supabase.js`.

---

## GIAI ĐOẠN 3: ĐỐI CHIẾU 1-1 BÁO CÁO ĐATN (`DoAnTotNghiep_Ban_Nop_Chinh_Thuc_V2_TranVanTien.docx`) VỚI DỰ ÁN THỰC TẾ

### 3.1. Bảng Mâu thuẫn Báo cáo vs Mã nguồn & Web Thực tế (Góc nhìn Giám khảo 3)

| STT | Nội dung khẳng định trong Báo cáo (`.docx`) | Thực tế trong Mã nguồn / SQL / Web Live | Mức độ |
| :---: | :--- | :--- | :--- |
| 1 | **Multi-Tenant `store_id` & `stores`:** Bảng 3.30, Bảng 4.1, Kết luận khẳng định CSDL có bảng `stores`, cột `HOADON.store_id (FK -> stores)` và RLS phân vùng theo cửa hàng; dẫn `invoice-anti-loss-and-multitenant.test.ts` để chứng minh. | Trong toàn bộ `supabase/` **không có bảng `stores` và không có cột `store_id`**. Tệp `tests/unit/invoice-anti-loss-and-multitenant.test.ts:65-83` **không import bất kỳ file code nào**, chỉ tự khai báo 1 object JSON rồi `expect` chính object đó! | **Chí mạng** |
| 2 | **ERD Vật lý chuẩn PK/FK & `TIMESTAMPTZ`:** Hình 3.48, Bảng 3.30–3.39 khai báo đầy đủ Khóa ngoại `FK`, ngày kiểu `TIMESTAMPTZ`, số lượng `INTEGER > 0`. | `supabase/staging_schema_init.sql` có **0 FK** trên toàn bộ 11 bảng nghiệp vụ; **100% cột ngày là `TEXT`**; vẫn còn cột `_RowNumber` của AppSheet. | **Chí mạng** |
| 3 | **Cột `DSNV.password`:** Bảng 3.29 ghi là *"NULL (Legacy) chỉ phục vụ dữ liệu mẫu ngoại tuyến; xác thực thực tế qua Supabase Auth"*. | `register`, `create-user`, `change-password`, `forgot-password` đều đọc/ghi trực tiếp **mật khẩu plaintext** lên bảng `DSNV` trên Supabase Cloud và dùng làm nguồn kiểm tra đăng nhập. | **Chí mạng** |
| 4 | **Số lượng & Thực chất kiểm thử Vitest:** Bảng 4.2, Bảng 3.12, Kết luận ghi **`39 bộ kiểm thử / 283 kịch bản (100% PASS)`**. | Chạy thật `npx vitest run` cho kết quả **`49 files / 363 tests PASS`**. Ngoài lệch số liệu, nhiều test dùng **mock DB sai hẳn tên bảng thật** (ví dụ `tests/eval/ai-agent-benchmark.test.ts:52-102` mock `CTHD`, `CONGTHUC`, `CA_LAM_VIEC`, `KITCHEN_ORDERS` không tồn tại trong Supabase). | **Nặng** |
| 5 | **Ma trận phân quyền RBAC (Bảng 3.14):** Khẳng định `Staff` bị chặn ở Báo cáo doanh thu & Quản lý nhân sự (`HTTP 403`), `Kitchen` bị hạn chế ở POS & bị chặn ở duyệt QR/Báo cáo. | Thực tế kiểm thử ở Phần 1C: cả `Staff` và `Kitchen` gõ thẳng URL đều mở **HTTP `200`** vào `/reports/sales`, `/reports/comprehensive`, `/nhanvien`, `/settingdata`, `/pos`; API `GET /api/db` mở công khai HTTP `200`; `POST /api/db` và `decision` không chặn vai trò. | **Chí mạng** |
| 6 | **Đặc tả REST API (Bảng 3.42):** <br>- `sepay-webhook` gọi `pos_pay_order`<br>- `POST /api/db` có `add_debt/settle`<br>- `POST /api/orders` trả `201 Created`<br>- `decision` nhận `orderId` và trả `403` | - `sepay-webhook.ts` không gọi `pos_pay_order`<br>- `api/db/route.ts` chỉ có `create/update/delete`, không có `add_debt/settle`<br>- `api/orders/route.ts` trả `200`, nhận `id` (không phải `orderId`) và `decision` không trả `403`. | **Nặng** |
| 7 | **Ý nghĩa cột `HOADON."Tổng tiền"`:** Bảng 3.30 mô tả *"Tổng giá trị hóa đơn thực thu"*. | `usePOS.ts:1280` & `checkout/route.ts:271` lưu `resolvedSubtotal` (**chưa trừ giảm giá, chưa cộng VAT**), khiến báo cáo doanh thu tính sai nếu có chiết khấu/VAT. | **Chí mạng** |
| 8 | **Số lượng bàn phục vụ:** Bảng 3.1 ghi **`20 bàn thực tế`**; Bảng 3.13, 3.16, 3.28 ghi **`24 bàn`** (4 khu vực). | Web live `/dashboard` ghi **`15 Bàn`**, `/tables` có **`24 bàn`**, `/order` có **`23 bàn`**. | **Nặng** |
| 9 | **Số lượng Yêu cầu Chức năng (FR):** Mở đầu (`[121]`) và Kết luận ghi **`35 yêu cầu chức năng (FR)`**. | Bảng 3.10 kéo dài đến **`FR-38`**, và 3 dòng cuối (`FR-36..38`) đột ngột đổi cột ưu tiên từ `Must/Should` sang tiếng Việt `Cao (Must-have)`. | **Trung bình** |
| 10 | **Định mức BOM & Dự báo Kho:** FR-22, FR-26, Hình 4.11 mô tả hệ thống khấu trừ BOM chuẩn xác & dự báo 30 ngày. | Web live `/menu/cauhinhnguyenlieu` chỉ có **`3/53` món có BOM** (`4` dòng), `NGUYENLIEU` không có cột tồn kho, `/inventory/forecast` xuất `1.560` dòng **toàn số `0.00`**. | **Chí mạng** |
| 11 | **Kết quả AI Benchmark (Bảng 4.5):** Báo cáo độ chính xác **`100,0%` tuyệt đối** ở cả 5 nhóm (`55/55` câu, nhóm câu mơ hồ chỉ `n = 2`). | Chạy trên bộ mock cục bộ (`ai-agent-benchmark.test.ts`) chứ không phải đánh giá độc lập trên dữ liệu thực tế với LLM thật; tỷ lệ `100%` và `n=2` không đạt chuẩn khoa học. | **Nặng** |
| 12 | **Khảo sát SUS (Bảng 4.6):** Đạt **`88,50 / 100` (Grade A+)** trên `n = 25` người. | Không có độ lệch chuẩn (SD), không có min/max, không tách nhóm tuổi/vai trò, không phụ lục phiếu gốc để đối chứng. | **Nặng** |
| 13 | **Mâu thuẫn Dòng thời gian (Bảng 3.12 vs TLTK):** Tiến độ làm đồ án ghi từ **`18/01/2027 – 16/05/2027`** (GĐ5 kiểm thử `04/2027`), trang bìa ghi `HÀ NỘI – 2027`. | Tài liệu tham khảo `[18–20]` ghi truy cập `tháng 10/2026`, dữ liệu vận hành trong repo là `2025–12/2026`, nhưng báo cáo đã viết ở thì quá khứ hoàn thành cho một mốc thời gian tương lai (`2027`). | **Nặng** |
| 14 | **Công nghệ (Bảng 2.1):** Chỉ khai báo `Next.js App Router` & `Tailwind CSS 3.4.x`. | Code dùng song song **Pages Router** (`src/pages/api/*`) và cài thêm `@tailwindcss/postcss@4.0.0`. | **Trung bình** |
| 15 | **Giá trị cột `DMHH` & `DSBAN`:** Bảng 3.27 ghi `DMHH.Trạng thái` là `Đang bán / Tạm hết / Ngừng kinh doanh`; Bảng 3.28 ghi `Lịch sử bàn` (1 dấu cách). | SQL & `orders/route.ts:102` lọc bắt buộc `'Hoạt động'`; cột SQL thật là `"Lịch sử  bàn"` (2 dấu cách). | **Trung bình** |
| 16 | **Ảnh giao diện Dashboard (Hình 4.2):** Ghi hiển thị **`21 phân hệ`**. | Web live Sidebar ghi **`28 ứng dụng`**. | **Trung bình** |

### 3.2. Lỗi Học thuật & Quy chuẩn Trình bày ĐATN của UTT
1. **Sai tiêu đề Trang bìa & Lỗi chính tả dính chữ:** Trang bìa ghi **`BÁO CÁO ĐỒ ÁN HỆ THỐNG THÔNG TIN`** (nhầm sang tên đồ án môn học, không phải *ĐỒ ÁN TỐT NGHIỆP*); tên GVHD và SV bị dính liền không khoảng cách (`LÊ THỊ CHITRẦN VĂN TIẾN`).
2. **Thiếu 4 phần đầu bắt buộc của cuốn ĐATN UTT:** Qua quét toàn văn file `.docx`, báo cáo **không có**: `LỜI CAM ĐOAN`, `LỜI CẢM ƠN`, `LỜI NÓI ĐẦU` và `DANH MỤC CÁC CHỮ VIẾT TẮT` (trong khi văn bản dùng dày đặc POS, KDS, OCC, CDC, BOM, RLS, RBAC, RAG, SUS, SLA).
3. **Sai cấu trúc Mục lục & Vị trí Danh mục:**
   - Mục lục trang 7 mất chữ `CHƯƠNG 1:` (chỉ hiện `TỔNG QUAN`), trong khi Chương 2, 3, 4 đều có chữ `CHƯƠNG X:`.
   - `DANH MỤC HÌNH ẢNH` và `DANH MỤC BẢNG BIỂU` bị đẩy xuống cuối báo cáo (trang 132–133, sau Tài liệu tham khảo) thay vì đặt ở phần đầu ngay sau Mục lục.
4. **Lộ dấu vết xuất thô từ Markdown / Sinh bằng AI ("mùi AI"):**
   - Có tới **55 đoạn văn** còn nguyên dấu backtick Markdown chưa xử lý (ví dụ: `` `/order` ``, `` `QROrderInbox` ``, `` `HTTP 409` ``, `` `n = ` ``).
   - Có **3 đoạn văn** còn nguyên cú pháp LaTeX thô chưa render (`\approx 0.01s`), xuất hiện ngay cả trong phần **KẾT LUẬN**.
   - Văn phong lạm dụng tính từ tuyệt đối (*"triệt tiêu hoàn toàn"*, *"0% lỗi"*, *"độ tin cậy công nghiệp"*, *"100% PASS"*, *"vượt trội"*), thiếu tính phản biện khách quan của một báo cáo kỹ thuật.

---

## GIAI ĐOẠN 4: CHẤM ĐIỂM THANG 10 & BỘ 15 CÂU HỎI "CHÉM" CỦA HỘI ĐỒNG UTT

### 4.1. Bảng Chấm điểm Tổng hợp (6 Nhóm Tiêu chí)

| STT | Nhóm tiêu chí đánh giá | Trọng số | Điểm (/10) | Mức độ lỗi chủ đạo | Lý do trừ điểm & Bằng chứng cốt lõi |
| :---: | :--- | :---: | :---: | :--- | :--- |
| 1 | **Tính cấp thiết, phân tích nghiệp vụ & Độ khác biệt** | 15% | **6.0** | Nặng | Hướng tiếp cận QR + POS + KDS + BOM + AI phù hợp quán trà sữa, nhưng thiếu 2 nghiệp vụ xương sống (Ca làm việc/Kết két & Khuyến mãi/Voucher); Size/Đồ ăn hardcode; BOM/Dự báo chưa khép kín. |
| 2 | **Thiết kế CSDL & Toàn vẹn dữ liệu** | 20% | **4.2** | **Chí mạng** | `0` FK trên 11 bảng nghiệp vụ; 100% cột ngày là `TEXT`; còn rác AppSheet (`_RowNumber`, sai chính tả cột); `NGUYENLIEU` thiếu cột tồn kho; `pos_pay_order` không trừ BOM/không cộng điểm; sai công thức `HOADON['Tổng tiền']`; hủy đơn không hoàn kho. |
| 3 | **Kiến trúc, Chất lượng mã nguồn & Bảo mật** | 20% | **3.5** | **Chí mạng** | Auth bypass qua cookie `staffUser`/`authToken` giả (`server.ts:148-175`); `GET /api/db` & `GET /api/auth/session?action=list` mở công khai HTTP `200`; chuỗi chiếm quyền Admin (Public register + plaintext `DSNV.password` + OTP trong `app_settings` + RLS mở); `checkout` tin giá client; SePay webhook không check đủ tiền; UI không chặn URL theo RBAC. |
| 4 | **Chức năng hệ thống (Trung bình 9 phân hệ)** | 20% | **5.3** | **Chí mạng** | Xem bảng chấm chi tiết 9 phân hệ bên dưới (Kho/Dự báo `3.5`, Phân quyền `3.5`, Menu/BOM `4.5`, Báo cáo `4.8` kéo điểm xuống rất mạnh). |
| 5 | **Giao diện UI/UX & Trải nghiệm vận hành thực tế** | 10% | **5.8** | Nặng | `/kitchen` vỡ tiêu đề 8 dòng ở `1440px`; `/menu/products` & `/nhanvien` tràn ngang; nút nổi QA/AI đè nút thao tác; `/order/menu` sai ảnh `Bạc xỉu`; `/settingdata` lộ PIN `2026`; lỗi `POST .../view -> 400` mọi trang. |
| 6 | **Báo cáo ĐATN (`.docx`) & Tính đồng bộ 1-1** | 15% | **4.5** | **Chí mạng** | Vẽ `store_id`/Multi-Tenant & FK không có thật; dẫn file test mock trống; sai bìa & thiếu 4 mục đầu UTT; 55 backtick + 3 `\approx`; số liệu mâu thuẫn (`15/20/23/24` bàn, `35/38` FR, `39/49` bộ test, mốc `2027`). |
| **TỔNG** | **ĐIỂM DỰ KIẾN HIỆN TẠI (QUY ĐỔI THANG 10)** | **100%** | **4.8 / 10** | — | **Cảnh báo: Dưới ngưỡng 5.0/10 — Rủi ro bị đánh trượt bảo vệ nếu không xử lý P0.** |

### 4.2. Chấm Điểm Chi tiết Từng Chức năng Hiện có trên Web

| Chức năng | Điểm (/10) | Mức độ lỗi | Bằng chứng trừ điểm trực tiếp |
| :--- | :---: | :---: | :--- |
| **1. Bán hàng POS (`/pos`)** | **6.0** | Nặng | Có OCC `cart-draft`, tách dòng `lineItemKey`, offline queue. Trừ nặng: checkout tin giá client (`checkout/route.ts:102-129`), input giỏ cho gõ `-2` không cập nhật tiền, desktop vẫn dùng bottom bar, nút nổi QA/AI che nút thêm món, mobile cắt badge. |
| **2. Menu, Topping & Định lượng BOM (`/menu/*`)** | **4.5** | **Chí mạng** | Có 53 món/11 nhóm nhưng chỉ `3/53` món có BOM (`50` món trống); Size L/đồ ăn hardcode; không có bảng quản trị Topping/Size; `Bạc xỉu` sai ảnh dưa hấu; `/menu/cauhinhnguyenlieu` tự mâu thuẫn COGS (`383đ` vs `0đ / 100% lãi gộp`); bảng tràn ngang & lặp 2 toolbar. |
| **3. Đơn hàng & Thanh toán (`/orders`, `checkout`, `sepay`)** | **5.5** | **Chí mạng** | Có soft delete, SePay webhook, `idempotency_key`. Trừ nặng: lưu `Tổng tiền = subtotal` lệch với báo cáo; SePay không kiểm tra đủ số tiền & update nhầm `pos_orders` cũ của bàn; hủy hóa đơn không hoàn kho/điểm; phân trang hiển thị `Trang 0`. |
| **4. Kho, Kiểm kê & Dự báo (`/menu/nguyenlieu`, `/inventory/*`)** | **3.5** | **Chí mạng** | `NGUYENLIEU` thiếu cột tồn kho (trừ BOM chết im lặng); 3 trang báo 3 tổng tiền tồn khác nhau (`4.07M` vs `4.3M` vs `15M`); gán `4.300.000` vào ô Số lượng; `forecast` 1.560 dòng toàn `0.00` bên cạnh nhận định hardcode & `DonGia: 45000`; `Robusta` mất dấu 5 Kg. |
| **5. Khách hàng & Khuyến mãi (`/khachhang`)** | **4.5** | Nặng | Có phân hạng/tích điểm nhưng chạy 100% ở client (`usePOS.ts:1185-1223`), không atomic; số liệu CRM (`150.5M`) tách rời hoàn toàn khỏi `HOADON` (`1.27M`); **không có module Khuyến mãi / Voucher** độc lập. |
| **6. Báo cáo, Thống kê & Dashboard (`/dashboard`, `/reports/*`)** | **4.8** | **Chí mạng** | Các màn `/reports/*` khớp tổng `HOADON`, nhưng công thức cộng thẳng `Tổng tiền` (bỏ qua Giảm giá/VAT) & tính cả `Ghi nợ` là sai kế toán; `/dashboard` hardcode giả `15 Bàn & QR`, `53 Món • 129 BOM`, `BOM 100%`; lộ nút `Đồng bộ DB Mẫu (Test)`; không chặn Staff truy cập. |
| **7. Phân quyền & Nhân viên (`/nhanvien`, Auth)** | **3.5** | **Chí mạng** | 4 lỗ hổng bảo mật Critical (cookie giả `staffUser`, lộ `/api/auth/session?action=list`, lưu plaintext `DSNV.password`, self-register thành nhân viên + OTP trong `app_settings`); UI không chặn URL theo quyền (`Pha chế` mở được `/pos`, `/reports/sales`, `/settingdata`); lộ PIN `2026`; còn 16 tài khoản rác QA. |
| **8. Màn hình Bếp KDS (`/kitchen`)** | **5.5** | Nặng | Có realtime, SLA 10 phút, batch prep. Trừ nặng: vỡ tiêu đề 8 dòng & cắt nút phải ở `1440px`; 12 đơn tồn từ `01/12` đều gắn `GẤP`; `decision` gộp món làm mất Size/Đường/Đá/Topping; `dismiss/complete` set `paid` không tạo `HOADON`; polling `/api/print/dispatch` liên tục. |
| **9. QR Order & Trợ lý AI (`/order`, `/settings/ai`)** | **6.5** | Nặng | Có luồng khách QR + Rule Engine + Audit log + Guardrail. Trừ nặng: vô hiệu hóa xác thực QR HMAC token (`orders/route.ts:81-91`); sai key `h2_system_features_config` vs `system_features_config`; `Bàn 01` QR lệch giỏ với POS; nút QA đè nút AI; lỗi `POST .../view -> 400`. |

### 4.3. Nhận xét Thẳng thắn: *Nếu hôm nay lên bảo vệ, sinh viên sẽ rớt điểm ở đâu nặng nhất?*
1. **Chết ngay tại phần Demo Bảo mật & Phân quyền (Hội đồng mở Tab Ẩn danh / DevTools):** Chỉ cần Giám khảo gõ `/api/db?table=HOADON` hoặc `/api/auth/session?action=list` là thấy toàn bộ dữ liệu quán + IP; hoặc dùng tài khoản Pha chế gõ thẳng `/reports/sales` xem doanh thu và `/pos` bán hàng. Toàn bộ phần thiết kế RBAC/RLS trong Chương 3 bị sụp đổ ngay tại chỗ.
2. **Chết tại phần Nghiệp vụ & Dữ liệu thực (Hội đồng bấm chéo các tab):** Bấm từ `/dashboard` (`15 Bàn, 129 BOM`) sang `/tables` (`24 Bàn`), `/menu/cauhinhnguyenlieu` (`50/53 món thiếu BOM, Giá vốn TB 0đ`), sang `/inventory/forecast` (`toàn số 0`), rồi qua `/inventory/transactions` (`Số lượng hiện tại: 4.300.000`). Hội đồng sẽ kết luận ngay: *"Số liệu trang trí giả, nghiệp vụ kho-bán hàng đứt gãy"*.
3. **Chết tại phần Phản biện Học thuật Báo cáo `.docx`:** Hội đồng đối chiếu 1-1 Bảng 3.30 (`store_id`), Hình 3.48 (FK), và tệp `invoice-anti-loss-and-multitenant.test.ts` (mock không import code) sẽ chất vấn trực diện về **tính trung thực của báo cáo** — lỗi nghiêm trọng nhất trong chấm ĐATN.

### 4.4. Bộ 15 Câu hỏi Vặn, Châm Chọc Khó Nhất của Hội đồng UTT (Kèm "Cái Bẫy" Đằng Sau)

1. **Câu 1 (GK3):** *"Trong Bảng 3.30, Bảng 4.1 và Kết luận, em khẳng định hệ thống có phân vùng Multi-Tenant `store_id` + bảng `stores` và chứng minh bằng file `invoice-anti-loss-and-multitenant.test.ts`. Tôi mở SQL ra không thấy `store_id`, còn file test chỉ tự tạo một biến JSON rồi `expect` chính biến đó — em giải thích thế nào?"*
   - **Cái bẫy:** Bắt quả tang viết tính năng "ảo" và test hình thức; nếu sinh viên cố cãi là có làm Multi-Tenant sẽ bị đánh trượt ngay vì gian dối học thuật.
2. **Câu 2 (GK1):** *"Hình 3.48 em vẽ ERD vật lý đầy đủ Khóa ngoại và kiểu `TIMESTAMPTZ`, nhưng trong `staging_schema_init.sql` lại có `0` FK, 100% ngày tháng là `TEXT`, còn nguyên cột `_RowNumber` và lỗi chính tả `'Trạng thái sự dụng bàn'`. Có phải em bê nguyên bảng từ AppSheet/Google Sheets sang rồi vẽ ERD cho có không?"*
   - **Cái bẫy:** Kiểm tra sinh viên có biết thiết kế CSDL quan hệ chuẩn 3NF hay chỉ xuất bảng phẳng từ công cụ no-code.
3. **Câu 3 (GK2):** *"Ngay bây giờ tôi không cần mật khẩu, chỉ gọi `GET /api/db?table=HOADON` hoặc `GET /api/auth/session?action=list`, hay gửi một cookie `staffUser={"username":"admin"}` tới `/api/db/manage` — chuyện gì sẽ xảy ra với toàn bộ dữ liệu quán trà sữa của em?"*
   - **Cái bẫy:** Cho thấy sự ngây thơ giữa "ẩn nút trên UI" / "tin cookie client" với xác thực thực sự phía Server.
4. **Câu 4 (GK2):** *"Bảng 3.29 em viết cột `DSNV.password` chỉ là Legacy ngoại tuyến, vậy tại sao các API `register`, `create-user`, `change-password` vẫn ghi mật khẩu plaintext lên `DSNV` trên Supabase Cloud, còn RLS lại cho bất kỳ ai tự đăng ký `Nhân viên` được phép đọc bảng `DSNV` và bảng `app_settings` đang chứa mã OTP quên mật khẩu của Admin?"*
   - **Cái bẫy:** Phơi bày chuỗi lỗ hổng leo thang đặc quyền (OWASP A01, A02, A07) khiến Supabase Auth trở nên vô nghĩa.
5. **Câu 5 (GK1):** *"Một đơn 100.000đ, khách VIP được giảm 20.000đ, thực thu 80.000đ. Mở `usePOS.ts` và `useReportData.ts` ra, báo cáo của em ghi doanh thu là 100.000đ hay 80.000đ? Và một đơn 'Ghi nợ' chưa thu được đồng nào em cũng cộng vào doanh thu luôn sao?"*
   - **Cái bẫy:** Kiểm tra tư duy kế toán doanh thu gộp vs doanh thu thuần vs công nợ phải thu.
6. **Câu 6 (GK2):** *"Nếu khách quét VietQR nhưng cố tình chuyển khoản **1.000đ** kèm nội dung `H2 HD1024` cho đơn 500.000đ, webhook SePay của em xử lý ra sao? Và nếu bàn đó đã bán 50 đơn trong tháng, dòng code cập nhật `pos_orders` không lọc `unpaid` ở `sepay-webhook.ts` sẽ gây hậu quả gì?"*
   - **Cái bẫy:** Soi khả năng xử lý edge case thanh toán tự động và lỗi logic truy vấn DB.
7. **Câu 7 (GK2):** *"Tại sao khi khách đặt qua `/api/orders` thì server tự tính lại giá từ `DMHH`, nhưng khi thu ngân bấm thanh toán ở `/api/pos/checkout` thì server lại tin 100% giá tiền và số lượng từ trình duyệt gửi lên?"*
   - **Cái bẫy:** Bắt lỗ hổng Price Tampering và sự thiếu nhất quán trong kiến trúc API.
8. **Câu 8 (GK1):** *"Em nói giá trị cốt lõi của đề tài là định mức BOM chống thất thoát cho quán gia đình. Nhưng trên web thật: 50/53 món chưa có BOM, bảng `NGUYENLIEU` không có cột `Số lượng tồn`, `pos_pay_order` không trừ kho, và hủy hóa đơn cũng không hoàn kho — vậy em đang chống thất thoát bằng niềm tin à?"*
   - **Cái bẫy:** Đánh thẳng vào tuyên bố giá trị trung tâm của đồ án.
9. **Câu 9 (GK1 & GK2):** *"Tại sao trên web live, Dashboard ghi `15 Bàn & 129 BOM (100%)` nhưng trang Bàn có `24`, trang BOM chỉ có `4`; 3 trang Kho báo 3 con số tồn kho khác nhau (`4,07 triệu` – `4,3 triệu` – `15 triệu`); còn trang Dự báo 30 ngày toàn `0.00` nhưng vẫn khuyên `Robusta +15%`?"*
   - **Cái bẫy:** Chứng minh hệ thống đang hardcode số liệu hiển thị và các module không liên thông với nhau.
10. **Câu 10 (GK1):** *"Quán nhà em chạy 2 ca Sáng và Tối. Cuối ca Sáng bàn giao cho ca Tối, làm sao chủ quán biết trong két tiền mặt phải có đúng bao nhiêu tiền, thiếu hụt ở ca nào, và khóa sổ ra sao?"*
    - **Cái bẫy:** Chỉ ra lỗ hổng nghiệp vụ thực tế cực lớn khi thiếu quản lý Ca làm việc (Shift & Cash Drawer).
11. **Câu 11 (GK1):** *"Tại sao Size L (`+5.000đ`) và nhóm đồ ăn lại bị viết cứng trong code (`orders/route.ts`) mà không có bảng cấu hình Size/Topping/Voucher? Nếu tuần sau quán thêm Size XL hoặc chạy mã giảm giá `NOEL20` thì chủ quán phải nhờ sinh viên sửa code à?"*
    - **Cái bẫy:** Đánh giá khả năng thiết kế mô hình dữ liệu mềm dẻo vs hardcode.
12. **Câu 12 (GK2):** *"Em dành hẳn mục 2.1.2 để thuyết trình về OCC chống mất món bằng cột `version`. Vậy tại sao khi thu ngân duyệt đơn QR trong `decision/route.ts`, hệ thống lại cập nhật `pos_cart_drafts` mà không kiểm tra `version`, và còn gộp 2 ly khác Size/Topping thành 1 dòng?"*
    - **Cái bẫy:** Kiểm tra sinh viên có thực sự hiểu và áp dụng nhất quán OCC hay chỉ cài đặt ở 1 nơi rồi viết lý thuyết chung.
13. **Câu 13 (GK2):** *"Tài khoản `audit_phache_utt` chỉ được cấp quyền xem Bếp, tại sao gõ thẳng URL `/reports/sales`, `/nhanvien`, `/pos`, `/settingdata` vẫn vào xem bình thường? Vậy cột `Quyền View` trong bảng `DSNV` của em dùng để trang trí Sidebar thôi đúng không?"*
    - **Cái bẫy:** Khẳng định lại bằng chứng kiểm thử thực tế ở Giai đoạn 1.
14. **Câu 14 (GK3):** *"Bảng 4.5 em báo cáo AI chính xác **100,0%** (nhóm mơ hồ thử đúng `2` mẫu, chạy trên mock `CTHD`/`CONGTHUC`), còn Bảng 4.6 khảo sát SUS đạt **88,50/100 (Grade A+)** nhưng không có độ lệch chuẩn, không dữ liệu thô, và Bảng 3.12 lại ghi thời gian làm đồ án là tháng **01–05/2027**. Em lấy những con số này ở đâu ra?"*
    - **Cái bẫy:** Phản biện tính khoa học và tính xác thực của phương pháp thực nghiệm.
15. **Câu 15 (GK3):** *"Em đọc lại trang bìa, Mục lục và Kết luận cuốn báo cáo của em chưa? Trang bìa ghi 'Đồ án Hệ thống thông tin', thiếu Lời cam đoan và Danh mục chữ viết tắt, Mục lục mất 'Chương 1:', danh mục hình/bảng nằm cuối sách, còn nguyên 55 dấu backtick Markdown và 3 ký tự `\approx` thô — đây là báo cáo tự viết hay copy nguyên từ AI sang Word rồi đi in?"*
    - **Cái bẫy:** Đánh giá thái độ làm việc học thuật của sinh viên trước Hội đồng.

---

## GIAI ĐOẠN 5: KẾ HOẠCH KHẮC PHỤC & CHIẾN LƯỢC TẠO KHÁC BIỆT

### 5.1. Lộ trình Khắc phục 3 Mức độ

#### Mức P0 — CHÍ MẠNG (Bắt buộc sửa triệt để trước khi nộp báo cáo & bảo vệ)
1. **Vá sạch 6 lỗ hổng Bảo mật Critical:**
   - Xóa bỏ cơ chế fallback tin cookie `staffUser` / `authToken` giả trong `src/lib/supabase/server.ts`; chỉ chấp nhận Supabase Auth JWT đã xác thực (`supabase.auth.getUser()`).
   - Bắt buộc xác thực và phân quyền RBAC trên **toàn bộ API**: khóa `GET /api/db` (chỉ nhân viên đã đăng nhập, chặn `DSNV` cho non-Admin, chặn `DMHH.Giá vốn` cho QR/bếp); khóa `POST /api/db` theo từng bảng và hành động; khóa `GET/POST/DELETE /api/auth/session` (chỉ self hoặc Admin); kiểm tra role Admin/Staff tại `POST /api/pos/orders/decision`.
   - Đóng hoặc gắn mã mời/phê duyệt Admin cho `POST /api/auth/register`; xóa bỏ lưu mật khẩu plaintext vào `DSNV.password` và `src/data/DSNV.json`; không lưu OTP vào `app_settings` (dùng bảng riêng không có RLS select cho user thường + hash OTP + giới hạn 5 lần thử + dùng `crypto.randomInt`).
   - Chặt lại RLS trên PostgreSQL theo vai trò thực sự thay vì `using (true)` cho mọi `authenticated`.
   - Sửa `POST /api/pos/checkout` luôn tra cứu và tính lại `Đơn giá`, `Thành tiền`, `Tổng tiền` từ bảng `DMHH` trên server (chặn giá/số lượng `<= 0`), gọi atomic RPC.
   - Sửa `sepay-webhook.ts`: bắt buộc `SEPAY_API_KEY`, xác minh `transferAmount >= expectedAmount`, lọc `.eq('payment_status', 'unpaid')` khi update `pos_orders`, lưu vết giao dịch đã xử lý vào DB thay vì `Set` trong RAM.
   - Bật bắt buộc xác thực chữ ký HMAC `verifyTableQrToken()` khi `FEATURE_QR_TOKEN=true`; commit & deploy bản vá auth của `/api/auth/create-user`; xóa mã PIN `2026` khỏi UI `/settingdata`.
   - Chặn truy cập trái phép theo `Quyền View` & `Role` ngay trong Middleware/Server Guard cho toàn bộ `/reports/*`, `/nhanvien`, `/settingdata`, `/pos`, `/inventory/*`.
2. **Sửa Toàn vẹn CSDL & Công thức Nghiệp vụ:**
   - Bổ sung Khóa ngoại (`FOREIGN KEY`) chuẩn cho các bảng liên quan (`HOADONDETAIL → HOADON/DMHH`, `CAUHINH → DMHH/NGUYENLIEU`, `pos_orders → DSBAN`); chuyển các cột ngày sang `TIMESTAMPTZ`; sửa tên cột sai chính tả/dấu cách kép; tách chi tiết `NHAPXUATKHO` & `KIEMKEKHO` hoặc chuẩn hóa rõ schema.
   - Sửa đồng bộ công thức doanh thu: tách rõ `Tạm tính` (subtotal) và `Tổng thanh toán / Thực thu` (`subtotal + VAT - Giảm giá`); không tính hóa đơn `'Ghi nợ'` vào doanh thu tiền đã thu (tách thành chỉ tiêu *Công nợ phát sinh*).
   - Bổ sung cột tồn kho thực tế (hoặc bảng `TONKHO_NGUYENLIEU` chuẩn hóa) và đưa logic **trừ kho BOM + cộng điểm/nâng hạng khách hàng** vào trong RPC nguyên tử `pos_pay_order`; bổ sung RPC/logic **hoàn kho & hoàn điểm** khi hủy hóa đơn.
   - Sửa `decision/route.ts` để gộp đơn QR dùng `lineItemKey` (giữ nguyên Size/Đường/Đá/Topping/Giá) và tuân thủ kiểm tra `version` OCC.
3. **Làm sạch Web Demo & Đồng nhất Số liệu:**
   - Bỏ hardcode `15 Bàn & QR`, `53 Món • 129 BOM`, `BOM 100%` trên `/dashboard`, truy vấn số liệu thực từ DB.
   - Khai báo BOM đầy đủ cho ít nhất toàn bộ các món đồ uống đang bán (40+ món) để BOM & Costing hoạt động thật; sửa khối `ERP Costing` tại `/menu/cauhinhnguyenlieu` cho khớp giá vốn; đồng nhất **một công thức duy nhất** tính tồn kho và giá trị tồn kho cho cả `/menu/nguyenlieu`, `/inventory/transactions`, `/inventory/stocktake`; sửa `useForecast.ts` tính theo tiêu hao BOM thực tế và bỏ `DonGia: 45000`.
   - Dọn sạch toàn bộ tài khoản rác QA (`qa_subagent_*`, `test_*`, `android`, `ios`, `linux`), đơn demo cũ `01/12` trên `/kitchen`, ảnh sai của `Bạc xỉu`, xóa nút `Đồng bộ DB Mẫu (Test)` trên môi trường public; fix lỗi `POST /534cf5f08208ce01/view -> 400`; sửa vỡ layout `/kitchen`, tràn ngang `/menu/products` & `/nhanvien`, đè nút QA/AI và lỗi validation số âm trong drawer giỏ hàng.
4. **Sửa triệt để Báo cáo `.docx` theo Chuẩn UTT:**
   - Sửa trang bìa thành **BÁO CÁO ĐỒ ÁN TỐT NGHIỆP**, chỉnh đúng tên GVHD/SV, sửa mốc thời gian cho hợp logic thực tế.
   - Bổ sung đủ 4 mục đầu bắt buộc: **Lời cam đoan**, **Lời cảm ơn**, **Lời nói đầu**, **Danh mục chữ viết tắt**; sửa Mục lục có `CHƯƠNG 1:`; chuyển `Danh mục hình ảnh` và `Danh mục bảng biểu` lên đầu cuốn.
   - Xóa sạch **55 dấu backtick**, **3 chuỗi `\approx`**, bỏ văn phong thổi phồng; **gỡ bỏ các nội dung không có thật** (`store_id`/Multi-Tenant hoặc triển khai thật nếu giữ) và đồng bộ 100% Từ điển dữ liệu, ERD, Bảng API, RBAC, số bàn, số FR, số test Vitest với thực tế mã nguồn & DB.

#### Mức P1 — QUAN TRỌNG (Nâng đồ án từ mức Đạt/Khá lên Giỏi)
1. **Xây dựng Module Quản lý Ca làm việc & Đối soát Két tiền (`CA_LAM_VIEC` / Shift Reconciliation):** Mở ca nhập tiền đầu ca → Hệ thống tổng hợp doanh thu Tiền mặt / Chuyển khoản / Chi phí nhập lẻ phát sinh trong ca → Cuối ca nhân viên đếm tiền thực tế → Tính tự động chênh lệch thừa/thiếu két và xuất biên bản giao ca.
2. **Chuẩn hóa Bảng Động cho Size, Topping & Khuyến mãi (Voucher):** Chuyển quy tắc Size (`M/L/XL`), danh sách Topping, và mã Khuyến mãi (giảm `%` hoặc `VNĐ`, thời hạn, điều kiện đơn tối thiểu) vào CSDL để Admin quản trị trên UI thay vì hardcode trong `orders/route.ts`.
3. **Hợp nhất Kiến trúc & Vệ sinh Repo:** Chuyển toàn bộ API còn lại từ `src/pages/api/*` sang App Router `src/app/api/*`; loại bỏ thư viện trùng lặp trong `package.json`; xóa file rác (`.txt`, `.pdf`, `.docx` bản nháp).

#### Mức P2 — TỐI ƯU NÂNG CAO (Chốt điểm Xuất sắc 9+)
1. **Báo cáo Biên lợi nhuận Gộp Thực tế theo Món & Nhóm món:** Tính giá vốn động theo giá nhập bình quân gia quyền từ `NHAPXUATKHO` × định mức `CAUHINH`.
2. **Bộ Kiểm thử Tích hợp Thực thi trên Supabase Staging Thật:** Viết integration test (không mock schema giả) kiểm chứng transaction `pos_pay_order`, OCC `409 Conflict`, và kiểm thử bảo mật tự động OWASP API.

---

### 5.2. 5 Chiến lược Tạo Khác Biệt Rõ Rệt So Với 100 Đồ Án CRUD Sinh Viên

Thay vì để Hội đồng xếp H2MilkTea vào nhóm *"đồ án web quản lý bán hàng CRUD đơn thuần gắn thêm chatbot"*, nên tập trung đúng **5 điểm neo thực chiến** sau (đều khả thi trên nền tảng sẵn có của quán gia đình):

1. **Hệ thống Kiểm soát Thất thoát 3 Chiều (`3-Way Variance Control`):**
   - Khép kín vòng lặp: **Đơn bán POS (`HOADONDETAIL`) × Định mức (`CAUHINH`) = Tồn lý thuyết** vs **Kiểm kê thực tế (`KIEMKEKHO`)** vs **Doanh thu Tiền mặt Két Ca (`CA_LAM_VIEC`)**.
   - Xuất được báo cáo thực tế: *"Hôm nay bán 120 ly, lý thuyết tiêu hao 3,60 kg trân châu, kiểm kê cuối ngày hao 4,15 kg → chênh lệch hao hụt 0,55 kg (vượt ngưỡng cho phép 5%)"*. Đây là bài toán sống còn của mọi chủ quán trà sữa mà gần như 0% đồ án sinh viên làm tới nơi.
2. **Dữ liệu Thực nghiệm Vận hành Thực tế tại Quán Gia Đình (Real-World Pilot Study 2–4 tuần):**
   - Dùng chính quán H2MilkTea của gia đình chạy thật 2–4 tuần (ẩn danh hóa khách hàng), trích xuất log thật từ PostgreSQL để phân tích trong Chương 4: phân bố đơn theo khung giờ cao điểm, tỷ lệ đơn QR tại bàn vs tại quầy, thời gian pha chế thực tế (`ready_at - created_at` trên KDS), tỷ lệ hao hụt nguyên liệu trước/sau khi áp dụng BOM. Dữ liệu thật có dấu vết thực nghiệm đánh bại mọi bảng số liệu tự chế 100%.
3. **Kiểm thử Toàn vẹn Giao dịch & Bảo mật Có Bằng Chứng Tái lập (Reproducible Concurrency & Security Suite):**
   - Tạo script stress test chạy thẳng vào PostgreSQL Staging mô phỏng 20 request thanh toán/chuyển bàn đồng thời → in log chứng minh `0` hóa đơn trùng (`idempotency_key`), `0` tồn kho âm (`FOR UPDATE`), và `HTTP 409` OCC hoạt động đúng khi 2 thiết bị cùng sửa giỏ. Kèm báo cáo Security Regression Test chứng minh toàn bộ API nhạy cảm chặn đúng `401/403`.
4. **Đánh giá Khoa học Trợ lý AI Có Error Analysis Trung thực (Không "100% ảo"):**
   - Xây dựng tập đánh giá ~150–200 câu lệnh tiếng Việt tự nhiên đời thực (gõ tắt, sai chính tả, đổi ý giữa câu, câu đa ý định, câu ngoài menu, câu prompt injection). Báo cáo rõ **Precision / Recall / F1**, phân loại các ca AI vẫn lỗi (Error Analysis), tỷ lệ câu được Tầng 1 Rule Engine chặn trước không tốn tiền token LLM (kèm số liệu chi phí tiết kiệm thực tế), và biểu đồ p50/p95 độ trễ thật.
5. **Trình diễn Trực tiếp Kịch bản Mất mạng tại Quầy (Offline-First Resilience Demo):**
   - Trong buổi bảo vệ, chủ động tắt Wi-Fi trên trình duyệt Demo khi đang ở `/pos`, vẫn chốt thanh toán và lưu hóa đơn vào `offlineSyncQueue`, bật lại Wi-Fi để Hội đồng chứng kiến hệ thống tự động đồng bộ lên Supabase Cloud với `idempotency_key` mà không nhân đôi hóa đơn.

# Từ Điển Dữ Liệu & Đặc Tả Cơ Sở Dữ Liệu — H2 MilkTea

**Dự án:** Hệ thống Quản lý Bán hàng POS, Đặt món QR & Trợ lý AI cho quán trà sữa H2 MilkTea  
**Hệ quản trị CSDL:** PostgreSQL 15+ (Supabase — Project Báo cáo Thực tập/Đồ án: `qhvgvoisewsssoouuinq`)  
**Tài liệu liên quan:** [Sơ đồ ERD 19 bảng](../erd.md) · [SQL DDL Hoàn chỉnh](./h2milktea-complete-schema.sql) · [DBML cho dbdiagram.io](./h2milktea.dbml)

---

## 1. Tổng quan Kiến trúc Cơ sở dữ liệu

Cơ sở dữ liệu H2 MilkTea gồm **19 bảng** tổ chức thành **4 phân hệ nghiệp vụ**, kết hợp **9 Stored Procedures/Functions**, **38 Indexes** và **27 chính sách Row Level Security (RLS)**:

- **Tính toàn vẹn giao dịch (ACID & Idempotency):** Nghiệp vụ thanh toán, trừ kho BOM và hủy đơn được thực thi nguyên tử trong hàm PostgreSQL `pos_pay_order`, `pos_cancel_invoice`, `pos_transfer_table_cart`, kết hợp `idempotency_key` (unique partial index) chống lập hóa đơn kép và `sepay_processed_transactions` chống trùng webhook ngân hàng.
- **Kiểm soát đồng bộ đa thiết bị:** Bảng `pos_cart_drafts` sử dụng cột `version` theo mô hình Optimistic Concurrency Control (OCC) tránh mất món khi thu ngân và nhân viên phục vụ thao tác song song.
- **Minh bạch sổ cái kho:** Mọi thay đổi tồn kho trên `NGUYENLIEU` đều được ghi vết tuần tự vào bảng `KHO_LEDGER` (`ton_truoc` → `so_luong_thay_doi` → `ton_sau`).
- **Bảo mật theo vai trò (RBAC & RLS):** Toàn bộ 19 bảng bật RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`), phân tách quyền đọc/ghi theo 4 hàm kiểm tra vai trò (`is_active_staff`, `is_cashier_or_higher`, `is_admin_or_manager`, `current_staff_role`).

---

## 2. Chi tiết Từ điển Dữ liệu (19 Bảng)

### 2.1. Phân hệ Bán hàng POS & Đặt món QR tại bàn

#### Bảng `DSBAN` — Danh sách Bàn phục vụ (8 cột)

- **Mô tả:** Quản lý sơ đồ bàn theo khu vực, sức chứa và trạng thái phục vụ trên POS và QR Menu.
- **Khóa chính:** `IDBAN`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDBAN` | `text` | **PK**, NOT NULL | Mã định danh bàn duy nhất (vd: B001, BAN001...) |
| 3 | `Tên bàn` | `text` | NOT NULL | Tên hiển thị bàn phục vụ tại POS & menu QR |
| 4 | `Khu vực` | `text` | NULL | Phân khu bàn (Tầng 1, Tầng 2, Ngoài trời, Mang về) |
| 5 | `Sức chứa tối đa` | `numeric` | DEFAULT `4` | Số khách tối đa của bàn (mặc định 4) |
| 6 | `Trạng thái` | `text` | DEFAULT `'Trống'::text` | Trạng thái hoạt động (Đang hoạt động / Bảo trì / Đã thanh toán / Đã hủy...) |
| 7 | `Lịch sử  bàn` | `jsonb` | NULL | Nhật ký thay đổi trạng thái bàn dạng JSONB (tương thích schema cũ) |
| 8 | `Lịch sử bàn` | `text` | NULL | Ghi chú lịch sử bàn dạng chuỗi |

#### Bảng `DMHH` — Danh mục Hàng hóa / Thực đơn (11 cột)

- **Mô tả:** Lưu trữ toàn bộ 53 sản phẩm đồ uống và món ăn vặt kèm giá bán, giá vốn ước tính và trạng thái.
- **Khóa chính:** `IDSP`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDSP` | `text` | **PK**, NOT NULL | Mã định danh sản phẩm duy nhất (vd: SP001) |
| 3 | `Tên sản phẩm` | `text` | NOT NULL | Tên món đồ uống hoặc món ăn vặt hiển thị trên POS & Menu QR |
| 4 | `Hình ảnh` | `text` | NULL | URL ảnh minh họa món ăn/đồ uống (Cloudinary) |
| 5 | `Loại sản phẩm` | `text` | NULL | Nhóm danh mục món (Trà sữa, Trà, Cà phê, Nước ép, Ăn vặt...) |
| 6 | `Đơn vị tính` | `text` | NULL | Đơn vị bán/lưu trữ (Ly, Đĩa, Kg, Lít, Hộp...) |
| 7 | `Giá vốn` | `numeric` | NULL | Giá vốn ước tính của sản phẩm (VNĐ) |
| 8 | `Đơn giá` | `numeric` | NOT NULL, DEFAULT `0` | Đơn giá bán niêm yết (VNĐ) |
| 9 | `Mô tả` | `text` | NULL | Mô tả ngắn về hương vị hoặc thành phần món |
| 10 | `Trạng thái` | `text` | DEFAULT `'Hoạt động'::text` | Trạng thái hoạt động (Đang hoạt động / Bảo trì / Đã thanh toán / Đã hủy...) |
| 11 | `Lịch sử bán` | `jsonb` | NULL | Tham chiếu các dòng chi tiết hóa đơn đã bán gần đây (JSONB) |

#### Bảng `HOADON` — Hóa đơn Bán hàng (26 cột)

- **Mô tả:** Lưu thông tin hóa đơn bán lẻ, thuế/giảm giá, phương thức thanh toán, khóa chống trùng (`idempotency_key`) và thông tin hủy đơn.
- **Khóa chính:** `IDHOADON`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDHOADON` | `text` | **PK**, NOT NULL | Mã hóa đơn bán hàng duy nhất (vd: INV...) |
| 3 | `IDBAN` | `text` | Liên kết nghiệp vụ → DSBAN(IDBAN) | Mã định danh bàn duy nhất (vd: B001, BAN001...) |
| 4 | `Nhân viên` | `text` | NULL | Tên nhân viên thu ngân lập hóa đơn |
| 5 | `Khách hàng` | `text` | NULL | Tên khách hàng (hoặc "Khách lẻ" nếu khách vãng lai) |
| 6 | `Ngày` | `text` | NULL | Thời điểm lập hóa đơn chuẩn ISO-8601 UTC+7 (YYYY-MM-DDTHH:mm:ss+07:00) |
| 7 | `Tổng tiền` | `numeric` | DEFAULT `0` | Số tiền thanh toán cuối cùng = Tạm tính - Giảm giá + VAT (VNĐ) |
| 8 | `VAT` | `numeric` | DEFAULT `0` | Thuế giá trị gia tăng (VNĐ) |
| 9 | `Giảm giá` | `numeric` | DEFAULT `0` | Số tiền chiết khấu / giảm giá thành viên (VNĐ) |
| 10 | `Khách trả` | `numeric` | DEFAULT `0` | Số tiền khách thực đưa (VNĐ) |
| 11 | `Tiền thừa` | `numeric` | DEFAULT `0` | Tiền thối lại khách = Khách trả - Tổng tiền (VNĐ) |
| 12 | `Ghi chú` | `text` | NULL | Ghi chú thêm của đơn hàng / hóa đơn / cấu hình |
| 13 | `Trạng thái` | `text` | DEFAULT `'Hoàn thành'::text` | Trạng thái hoạt động (Đang hoạt động / Bảo trì / Đã thanh toán / Đã hủy...) |
| 14 | `Trạng thái sự dụng bàn` | `text` | NULL | Trạng thái bàn gắn với hóa đơn (tương thích ngược chính tả cũ) |
| 15 | `Loại thanh toán` | `text` | NULL | Phương thức thanh toán (Tiền mặt, Chuyển khoản, Ví điện tử) |
| 16 | `Hóa đơn chi tiết` | `jsonb` | NULL | Danh sách ID dòng chi tiết gắn với hóa đơn (JSONB) |
| 17 | `idempotency_key` | `text` | NULL | Khóa chống trùng lặp giao dịch khi nhấn thanh toán nhiều lần |
| 18 | `sepay_tx_id` | `text` | NULL | Mã giao dịch VietQR từ webhook Sepay đã đối khớp |
| 19 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 20 | `Tạm tính` | `numeric` | NULL | Tổng thành tiền các món trước giảm giá và VAT (VNĐ) |
| 21 | `Mã khách hàng` | `text` | Liên kết nghiệp vụ → KHACHHANG(IDKHACHHANG) | Mã khách hàng thành viên (NULL nếu Khách lẻ) |
| 22 | `Tiền nợ` | `numeric` | NOT NULL, DEFAULT `0` | Số tiền khách còn nợ (mặc định 0) |
| 23 | `Trạng thái sử dụng bàn` | `text` | NULL | Trạng thái trả bàn sau thanh toán (Đã trả bàn / Đang sử dụng) |
| 24 | `Lý do hủy` | `text` | NULL | Lý do hủy hóa đơn bắt buộc khi thực hiện hủy đơn |
| 25 | `Người hủy` | `text` | NULL | Tên quản lý/nhân viên thực hiện hủy hóa đơn |
| 26 | `Thời gian hủy` | `timestamptz` | NULL | Dấu thời gian ghi nhận hủy hóa đơn |

#### Bảng `HOADONDETAIL` — Chi tiết Hóa đơn (10 cột)

- **Mô tả:** Lưu từng dòng món bán trong mỗi hóa đơn kèm đơn giá tại thời điểm bán và tùy chọn pha chế.
- **Khóa chính:** `IDHOADONDETAIL`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDHOADONDETAIL` | `text` | **PK**, NOT NULL | Mã dòng chi tiết duy nhất ({IDHOADON}_{IDSP}) |
| 3 | `IDHOADON` | `text` | FK → HOADON(IDHOADON), NOT NULL | Mã hóa đơn bán hàng duy nhất (vd: INV...) |
| 4 | `IDSP` | `text` | FK → DMHH(IDSP) | Mã định danh sản phẩm duy nhất (vd: SP001) |
| 5 | `Tên sản phẩm` | `text` | NULL | Tên món đồ uống hoặc món ăn vặt hiển thị trên POS & Menu QR |
| 6 | `Đơn vị tính` | `text` | NULL | Đơn vị bán/lưu trữ (Ly, Đĩa, Kg, Lít, Hộp...) |
| 7 | `Đơn giá` | `numeric` | DEFAULT `0` | Đơn giá bán niêm yết (VNĐ) |
| 8 | `Số lượng` | `numeric` | DEFAULT `1` | Số lượng món đã bán trong dòng chi tiết |
| 9 | `Thành tiền` | `numeric` | DEFAULT `0` | Thành tiền dòng món = Đơn giá × Số lượng (VNĐ) |
| 10 | `Ghi chú` | `text` | NULL | Ghi chú thêm của đơn hàng / hóa đơn / cấu hình |

#### Bảng `pos_orders` — Đơn hàng Realtime (POS & QR) (23 cột)

- **Mô tả:** Điều phối vòng đời đơn hàng từ khách QR / quầy POS qua màn hình Bếp KDS đến lúc thanh toán.
- **Khóa chính:** `id`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `id` | `uuid` | **PK**, NOT NULL, DEFAULT `gen_random_uuid()` | Khóa chính bản ghi (UUID hoặc BIGINT tự tăng) |
| 2 | `source` | `text` | NOT NULL | Nguồn phát sinh (pos_orders: POS_COUNTER | QR_TABLE; ai_audit_logs: rule | llm | fallback) |
| 3 | `table_id` | `text` | FK → DSBAN(IDBAN) | Mã bàn đặt đơn (tham chiếu DSBAN.IDBAN) |
| 4 | `table_name` | `text` | NOT NULL | Tên bàn hiển thị tại thời điểm đặt đơn |
| 5 | `employee` | `text` | NULL | Tên thu ngân hoặc "Khách QR" |
| 6 | `items` | `jsonb` | NOT NULL | Mảng JSONB chi tiết từng món kèm size, đường, đá, topping, ghi chú |
| 7 | `subtotal` | `numeric` | NOT NULL, DEFAULT `0` | Tổng tạm tính trước VAT (VNĐ) |
| 8 | `vat_amount` | `numeric` | NOT NULL, DEFAULT `0` | Tiền thuế VAT (VNĐ) |
| 9 | `total_amount` | `numeric` | NOT NULL, DEFAULT `0` | Tổng giá trị đơn hàng (VNĐ) |
| 10 | `notes` | `text` | NOT NULL, DEFAULT `''::text` | Ghi chú chung của đơn hàng |
| 11 | `order_status` | `text` | NOT NULL | Trạng thái duyệt đơn (awaiting_confirmation | accepted | rejected | completed | cancelled | expired | cancelled_by_customer) |
| 12 | `kitchen_status` | `text` | NOT NULL | Trạng thái pha chế KDS (queued | preparing | ready | served) |
| 13 | `payment_status` | `text` | NOT NULL, DEFAULT `'unpaid'::text` | Trạng thái thanh toán (unpaid | paid | refunded) |
| 14 | `payment_method` | `text` | NULL | Phương thức thanh toán sử dụng khi tất toán |
| 15 | `invoice_id` | `text` | Liên kết nghiệp vụ → HOADON(IDHOADON) | Mã hóa đơn chính thức sinh ra sau khi thanh toán |
| 16 | `tracking_token` | `text` | NULL | Token bí mật giúp khách hàng QR theo dõi hoặc tự hủy đơn khi chưa duyệt |
| 17 | `idempotency_key` | `text` | NOT NULL | Khóa chống trùng lặp giao dịch khi nhấn thanh toán nhiều lần |
| 18 | `rejection_reason` | `text` | NULL | Lý do thu ngân từ chối đơn QR |
| 19 | `accepted_by` | `text` | NULL | Nhân viên thu ngân tiếp nhận / duyệt đơn |
| 20 | `status_version` | `integer` | NOT NULL, DEFAULT `1` | Số phiên bản trạng thái phục vụ kiểm soát đồng bộ đa thiết bị |
| 21 | `expires_at` | `timestamptz` | NULL | Thời điểm hết hạn tự động cho đơn QR chờ duyệt / mã OTP |
| 22 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 23 | `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian cập nhật cuối cùng (timestamptz UTC) |

#### Bảng `pos_cart_drafts` — Giỏ hàng nháp đa thiết bị (6 cột)

- **Mô tả:** Lưu giỏ hàng tạm theo từng bàn với cơ chế khóa lạc quan (`version` OCC) giúp đồng bộ đa máy tại quầy.
- **Khóa chính:** `table_id`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `table_id` | `text` | **PK**, PK / Liên kết → DSBAN(IDBAN), NOT NULL | Mã bàn đặt đơn (tham chiếu DSBAN.IDBAN) |
| 2 | `cart` | `jsonb` | NOT NULL, DEFAULT `'[]'::jsonb` | Mảng JSONB danh sách món hiện có trong giỏ nháp của bàn |
| 3 | `selected_customer` | `jsonb` | NULL | Thông tin JSONB khách hàng đang gắn vào giỏ nháp |
| 4 | `version` | `bigint` | NOT NULL, DEFAULT `1` | Số phiên bản khóa lạc quan (Optimistic Concurrency Control) tránh ghi đè giỏ hàng |
| 5 | `updated_by` | `uuid` | FK → auth.users(id) | UUID Supabase Auth của nhân viên chỉnh sửa lần cuối |
| 6 | `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian cập nhật cuối cùng (timestamptz UTC) |

### 2.2. Phân hệ Kho Nguyên liệu & Định mức BOM

#### Bảng `NHACUNGCAP` — Nhà cung cấp Nguyên liệu (16 cột)

- **Mô tả:** Quản lý thông tin pháp nhân, đầu mối liên hệ, điều khoản thanh toán và lịch sử đặt hàng.
- **Khóa chính:** `IDNhaCungCap`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `IDNhaCungCap` | `text` | **PK**, NOT NULL | Mã nhà cung cấp duy nhất (vd: NCC001) |
| 2 | `TenNhaCungCap` | `text` | NOT NULL | Tên doanh nghiệp / hợp tác xã cung cấp nguyên liệu |
| 3 | `MaSoThue` | `text` | NULL | Mã số thuế nhà cung cấp |
| 4 | `DiaChi` | `text` | NULL | Địa chỉ trụ sở / kho giao nhận |
| 5 | `SoDienThoai` | `text` | NULL | Số điện thoại tổng đài nhà cung cấp |
| 6 | `Email` | `text` | NULL | Địa chỉ email liên hệ |
| 7 | `NguoiDaiDien` | `text` | NULL | Tên người phụ trách đầu mối đơn hàng |
| 8 | `SoDienThoaiLienHe` | `text` | NULL | Số điện thoại trực tiếp người đại diện |
| 9 | `EmailLienHe` | `text` | NULL | Email người đại diện |
| 10 | `NgayHopTac` | `text` | NULL | Ngày bắt đầu hợp tác (DD/MM/YYYY) |
| 11 | `TrangThai` | `text` | DEFAULT `'Đang hợp tác'::text` | Trạng thái hợp tác / xử lý phiếu (Đang hợp tác, Hoàn thành...) |
| 12 | `GhiChu` | `text` | NULL | Ghi chú nghiệp vụ chi tiết |
| 13 | `DanhGia` | `numeric` | DEFAULT `5` | Điểm đánh giá chất lượng phục vụ (thang 5.0) |
| 14 | `ThoiGianGiaoHang` | `text` | NULL | Thời gian cam kết giao hàng (vd: 1-2 ngày) |
| 15 | `PhuongThucThanhToan` | `text` | NULL | Điều khoản thanh toán công nợ với nhà cung cấp |
| 16 | `LichSuDatHang` | `jsonb` | NULL | Mảng JSONB lịch sử các đơn nhập hàng gần nhất |

#### Bảng `NGUYENLIEU` — Danh mục Nguyên vật liệu (10 cột)

- **Mô tả:** Theo dõi 52 nguyên liệu pha chế/bao bì, đơn vị quy đổi cơ sở, tồn kho hiện tại và ngưỡng cảnh báo.
- **Khóa chính:** `IDNguyenLieu`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDNguyenLieu` | `text` | **PK**, NOT NULL | Mã nguyên vật liệu duy nhất (vd: NVL001) |
| 3 | `Tên nguyên liệu` | `text` | NOT NULL | Tên nguyên liệu pha chế / bao bì |
| 4 | `Đơn vị tính` | `text` | NULL | Đơn vị bán/lưu trữ (Ly, Đĩa, Kg, Lít, Hộp...) |
| 5 | `Ghi chú` | `text` | NULL | Ghi chú thêm của đơn hàng / hóa đơn / cấu hình |
| 6 | `Số lượng cảnh báo` | `numeric` | DEFAULT `10` | Ngưỡng tồn kho tối thiểu để hệ thống phát cảnh báo sắp hết |
| 7 | `Đơn vị cơ sở` | `text` | NULL | Đơn vị nhỏ dùng khi pha chế theo BOM (Gram, ml, Cái...) |
| 8 | `Hệ số quy đổi` | `numeric` | DEFAULT `1` | Tỷ lệ quy đổi từ đơn vị nhập về đơn vị cơ sở (vd: 1 Kg = 1000 Gram) |
| 9 | `Số lượng tồn` | `numeric` | NOT NULL, DEFAULT `0` | Số lượng tồn kho thực tế hiện tại theo đơn vị tính |
| 10 | `Đơn giá nhập gần nhất` | `numeric` | NOT NULL, DEFAULT `0` | Đơn giá nhập kho mới nhất dùng để tính giá vốn BOM (VNĐ) |

#### Bảng `CAUHINH` — Định mức Công thức (BOM) (16 cột)

- **Mô tả:** Liên kết 1 món bán (`DMHH`) với nhiều nguyên liệu (`NGUYENLIEU`) để trừ kho tự động và tính giá vốn.
- **Khóa chính:** `IDCauHinh`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDCauHinh` | `text` | **PK**, NOT NULL | Mã dòng định mức BOM duy nhất (vd: CFG001, BOM_SP001_NVL001) |
| 3 | `IDSP` | `text` | FK → DMHH(IDSP), NOT NULL | Mã định danh sản phẩm duy nhất (vd: SP001) |
| 4 | `IDNguyenLieu` | `text` | FK → NGUYENLIEU(IDNguyenLieu), NOT NULL | Mã nguyên vật liệu duy nhất (vd: NVL001) |
| 5 | `Tên sản phẩm` | `text` | NULL | Tên món đồ uống hoặc món ăn vặt hiển thị trên POS & Menu QR |
| 6 | `Tên nguyên liệu` | `text` | NULL | Tên nguyên liệu pha chế / bao bì |
| 7 | `Số lượng cần` | `numeric` | DEFAULT `0` | Định lượng nguyên liệu cần dùng cho 1 đơn vị thành phẩm |
| 8 | `Đơn vị sử dụng` | `text` | NULL | Đơn vị đo định lượng trong công thức (g, ml, Cái...) |
| 9 | `Đơn vị gốc` | `text` | NULL | Đơn vị tồn kho gốc của nguyên liệu (Kg, Lít, Hộp...) |
| 10 | `Hệ số quy đổi` | `numeric` | DEFAULT `1` | Tỷ lệ quy đổi từ đơn vị nhập về đơn vị cơ sở (vd: 1 Kg = 1000 Gram) |
| 11 | `Số lượng quy đổi` | `numeric` | DEFAULT `0` | Lượng trừ kho theo đơn vị gốc = Số lượng cần / Hệ số quy đổi |
| 12 | `Ghi chú` | `text` | NULL | Ghi chú thêm của đơn hàng / hóa đơn / cấu hình |
| 13 | `Trạng thái` | `text` | DEFAULT `'Hoạt động'::text` | Trạng thái hoạt động (Đang hoạt động / Bảo trì / Đã thanh toán / Đã hủy...) |
| 14 | `Ngày tạo` | `text` | NULL | Thời điểm tạo hồ sơ / bản ghi |
| 15 | `Ngày cập nhật` | `text` | NULL | Thời điểm cập nhật gần nhất |
| 16 | `Loại cấu hình` | `text` | NULL | Phân loại công thức BOM (Cơ bản / Tùy chọn topping) |

#### Bảng `NHAPXUATKHO` — Phiếu Nhập / Xuất kho (10 cột)

- **Mô tả:** Ghi nhận chứng từ nhập hàng từ nhà cung cấp và xuất kho bổ sung quầy pha chế.
- **Khóa chính:** `IDGiaoDich`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `IDGiaoDich` | `text` | **PK**, NOT NULL | Mã phiếu nhập / xuất kho duy nhất (vd: GD001) |
| 2 | `LoaiGiaoDich` | `text` | NULL | Loại phiếu kho (Nhập kho | Xuất kho) |
| 3 | `NgayGiaoDich` | `text` | NULL | Thời điểm thực hiện giao dịch kho |
| 4 | `NhaCungCap` | `text` | NULL | Tên nhà cung cấp (nếu nhập) hoặc bộ phận nhận (nếu xuất) |
| 5 | `NhanVienThucHien` | `text` | NULL | Tên nhân viên thực hiện phiếu kho / kiểm kê |
| 6 | `GhiChu` | `text` | NULL | Ghi chú nghiệp vụ chi tiết |
| 7 | `TongTien` | `numeric` | DEFAULT `0` | Tổng giá trị hàng hóa trên phiếu nhập/xuất (VNĐ) |
| 8 | `TrangThai` | `text` | NULL | Trạng thái hợp tác / xử lý phiếu (Đang hợp tác, Hoàn thành...) |
| 9 | `ChiTiet` | `jsonb` | NULL | Mảng JSONB chi tiết từng mặt hàng nguyên liệu trong phiếu |
| 10 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |

#### Bảng `KIEMKEKHO` — Biên bản Kiểm kê kho (10 cột)

- **Mô tả:** Ghi nhận kiểm kê định kỳ/đột xuất, so sánh tồn sổ sách với tồn thực tế và giá trị chênh lệch.
- **Khóa chính:** `IDKiemKe`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `IDKiemKe` | `text` | **PK**, NOT NULL | Mã biên bản kiểm kê kho duy nhất (vd: KK001) |
| 2 | `NgayKiemKe` | `text` | NULL | Ngày/thời điểm thực hiện kiểm kê kho |
| 3 | `LoaiKiemKe` | `text` | NULL | Hình thức kiểm kê (Định kỳ | Đột xuất) |
| 4 | `NhanVienThucHien` | `text` | NULL | Tên nhân viên thực hiện phiếu kho / kiểm kê |
| 5 | `TrangThai` | `text` | NULL | Trạng thái hợp tác / xử lý phiếu (Đang hợp tác, Hoàn thành...) |
| 6 | `GhiChu` | `text` | NULL | Ghi chú nghiệp vụ chi tiết |
| 7 | `TongMatHang` | `numeric` | DEFAULT `0` | Tổng số mặt hàng nguyên liệu tham gia đợt kiểm kê |
| 8 | `TongGiaTri` | `numeric` | DEFAULT `0` | Tổng giá trị tồn kho thực tế ghi nhận tại kỳ kiểm kê (VNĐ) |
| 9 | `ChiTiet` | `jsonb` | NULL | Mảng JSONB chi tiết từng mặt hàng nguyên liệu trong phiếu |
| 10 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |

#### Bảng `KHO_LEDGER` — Sổ cái Biến động Tồn kho (12 cột)

- **Mô tả:** Bảng nhật ký bất biến ghi lại toàn bộ biến động tăng/giảm tồn kho kèm `ton_truoc`, `ton_sau` và chứng từ gốc.
- **Khóa chính:** `id`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `id` | `bigint` | **PK**, NOT NULL, DEFAULT `nextval('"KHO_LEDGER_id_seq"'::regclass)` | Khóa chính bản ghi (UUID hoặc BIGINT tự tăng) |
| 2 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 3 | `id_nguyen_lieu` | `text` | FK → NGUYENLIEU(IDNguyenLieu), NOT NULL | Mã nguyên liệu phát sinh biến động (FK → NGUYENLIEU) |
| 4 | `loai_bien_dong` | `text` | NOT NULL | Loại biến động kho (BAN_HANG_BOM | HOAN_KHO_HUY_DON | NHAP_KHO | XUAT_KHO | KIEM_KE | DIEU_CHINH) |
| 5 | `so_luong_thay_doi` | `numeric` | NOT NULL | Lượng thay đổi tồn kho (dương = tăng, âm = giảm) |
| 6 | `ton_truoc` | `numeric` | NOT NULL, DEFAULT `0` | Số lượng tồn ngay trước thời điểm phát sinh biến động |
| 7 | `ton_sau` | `numeric` | NOT NULL, DEFAULT `0` | Số lượng tồn ngay sau khi cộng/trừ biến động |
| 8 | `don_gia` | `numeric` | NOT NULL, DEFAULT `0` | Đơn giá nguyên liệu tại thời điểm ghi sổ cái |
| 9 | `ref_type` | `text` | NULL | Loại chứng từ tham chiếu (HOADON, NHAPXUATKHO, KIEMKEKHO, INIT_OPENING...) |
| 10 | `ref_id` | `text` | NULL | Mã chứng từ gốc tham chiếu |
| 11 | `ghi_chu` | `text` | NULL | Diễn giải chi tiết lý do biến động tồn kho |
| 12 | `nhan_vien` | `text` | NULL | Tên nhân viên thực hiện nghiệp vụ phát sinh |

### 2.3. Phân hệ Khách hàng & Nhân sự

#### Bảng `KHACHHANG` — Khách hàng Thân thiết (21 cột)

- **Mô tả:** Lưu hồ sơ thành viên, phân hạng (`Khách thường / VIP / Kim cương`), điểm tích lũy và tổng chi tiêu đối soát.
- **Khóa chính:** `IDKHACHHANG`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `IDKHACHHANG` | `text` | **PK**, NOT NULL | Mã khách hàng duy nhất (vd: KH001) |
| 3 | `Tên khách hàng` | `text` | NOT NULL | Họ và tên khách hàng thành viên |
| 4 | `Số điện thoại` | `text` | NULL | Số điện thoại liên hệ / tra cứu tích điểm |
| 5 | `Email` | `text` | NULL | Địa chỉ email liên hệ |
| 6 | `Địa chỉ` | `text` | NULL | Địa chỉ liên hệ |
| 7 | `Ngày sinh` | `text` | NULL | Ngày sinh (DD/MM/YYYY) |
| 8 | `Giới tính` | `text` | NULL | Giới tính (Nam / Nữ) |
| 9 | `Loại khách hàng` | `text` | DEFAULT `'Thường'::text` | Hạng thành viên (Khách thường | Khách VIP | Khách kim cương) |
| 10 | `Điểm tích lũy` | `numeric` | DEFAULT `0` | Điểm thưởng quy đổi theo tổng chi tiêu (10.000đ = 1 điểm) |
| 11 | `Tổng chi tiêu` | `numeric` | DEFAULT `0` | Tổng tiền đã thanh toán đối soát từ các hóa đơn hợp lệ (VNĐ) |
| 12 | `Lần mua cuối` | `text` | NULL | Thời điểm phát sinh giao dịch hợp lệ gần nhất |
| 13 | `Ghi chú` | `text` | NULL | Ghi chú thêm của đơn hàng / hóa đơn / cấu hình |
| 14 | `Trạng thái` | `text` | DEFAULT `'Hoạt động'::text` | Trạng thái hoạt động (Đang hoạt động / Bảo trì / Đã thanh toán / Đã hủy...) |
| 15 | `Ngày tạo` | `text` | NULL | Thời điểm tạo hồ sơ / bản ghi |
| 16 | `Ngày cập nhật` | `text` | NULL | Thời điểm cập nhật gần nhất |
| 17 | `Hóa đơn liên quan` | `jsonb` | NULL | Danh sách các mã hóa đơn gắn với khách hàng (JSONB) |
| 18 | `Ưu đãi hiện tại` | `jsonb` | NULL | Chính sách ưu đãi áp dụng theo hạng khách hàng (JSONB) |
| 19 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 20 | `Công nợ` | `numeric` | NOT NULL, DEFAULT `0` | Dư nợ hiện tại của khách hàng (mặc định 0) |
| 21 | `Lịch sử mua hàng` | `text` | NULL | Tóm tắt tần suất / lịch sử mua hàng |

#### Bảng `DSNV` — Danh sách Nhân viên & Phân quyền (15 cột)

- **Mô tả:** Quản lý tài khoản, vai trò RBAC (`Admin / Quản lý / Thu ngân / Pha chế`) và quyền truy cập từng phân hệ.
- **Khóa chính:** `username`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng đồng bộ tương thích từ nguồn bảng tính/JSON ban đầu |
| 2 | `username` | `text` | **PK**, NOT NULL | Tên đăng nhập duy nhất của nhân viên (PK) |
| 3 | `password` | `text` | NULL | Mật khẩu tài khoản cục bộ (NULL khi đã chuẩn hóa xác thực qua Supabase Auth) |
| 4 | `Họ và Tên` | `text` | NOT NULL | Họ và tên đầy đủ của nhân viên |
| 5 | `Chức vụ` | `text` | NULL | Chức danh công việc cụ thể |
| 6 | `Phòng` | `text` | NULL | Bộ phận trực thuộc (Quản lý / Vận hành) |
| 7 | `Phân quyền` | `text` | DEFAULT `'Nhân viên'::text` | Nhóm quyền RBAC chính (Admin | Quản lý | Thu ngân | Pha chế | Thủ kho) |
| 8 | `Email` | `text` | NULL | Địa chỉ email liên hệ |
| 9 | `Image` | `text` | NULL | Đường dẫn ảnh đại diện nhân viên |
| 10 | `Quyền View` | `text` | NULL | Danh sách màn hình cho phép truy cập trên giao diện |
| 11 | `Số điện thoại` | `text` | NULL | Số điện thoại liên hệ / tra cứu tích điểm |
| 12 | `Địa chỉ` | `text` | NULL | Địa chỉ liên hệ |
| 13 | `Ngày sinh` | `text` | NULL | Ngày sinh (DD/MM/YYYY) |
| 14 | `Ngày vào làm` | `text` | NULL | Ngày bắt đầu làm việc tại quán (DD/MM/YYYY) |
| 15 | `Ghi chú` | `text` | NULL | Ghi chú thêm của đơn hàng / hóa đơn / cấu hình |

### 2.4. Phân hệ AI Agent, Thanh toán & Hệ thống

#### Bảng `ai_audit_logs` — Nhật ký Kiểm toán AI Agent (13 cột)

- **Mô tả:** Ghi vết toàn bộ câu lệnh tự nhiên gửi lên AI, hành động phân tích, trạng thái duyệt và lý do chặn guardrail.
- **Khóa chính:** `id`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `id` | `text` | **PK**, NOT NULL, DEFAULT `(gen_random_uuid())::text` | Khóa chính bản ghi (UUID hoặc BIGINT tự tăng) |
| 2 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 3 | `staff_id` | `text` | Liên kết → DSNV(username) | Username / ID nhân viên gửi câu lệnh tới AI Agent |
| 4 | `staff_name` | `text` | NULL | Tên hiển thị nhân viên |
| 5 | `staff_role` | `text` | NULL | Vai trò nhân viên tại thời điểm ra lệnh |
| 6 | `raw_message` | `text` | NOT NULL | Nội dung câu lệnh tự nhiên nhân viên nhập/nói cho AI |
| 7 | `parsed_action` | `jsonb` | NOT NULL, DEFAULT `'{}'::jsonb` | Cấu trúc JSON hành động AI bóc tách được (action, items, targetTable...) |
| 8 | `source` | `text` | NOT NULL | Nguồn phát sinh (pos_orders: POS_COUNTER | QR_TABLE; ai_audit_logs: rule | llm | fallback) |
| 9 | `status` | `text` | NOT NULL | Trạng thái xử lý (ai_audit_logs: previewed/confirmed/rejected/blocked; support_feedbacks: open/in_progress/resolved) |
| 10 | `blocked_reason` | `text` | NULL | Lý do chặn khi vi phạm RBAC hoặc guardrail bảo mật |
| 11 | `latency_ms` | `integer` | DEFAULT `0` | Thời gian phản hồi của AI Agent tính bằng mili-giây |
| 12 | `model_name` | `text` | NULL | Tên mô hình LLM sử dụng (NULL nếu xử lý bằng Rule Engine cục bộ) |
| 13 | `prompt_version` | `text` | NULL | Phiên bản bộ quy tắc / prompt của AI Agent |

#### Bảng `support_feedbacks` — Phiếu Hỗ trợ & Báo lỗi Nội bộ (20 cột)

- **Mô tả:** Tiếp nhận góp ý/lỗi từ nhân viên kèm chẩn đoán trình duyệt và lịch sử lỗi đã ẩn PII.
- **Khóa chính:** `id`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `id` | `uuid` | **PK**, NOT NULL, DEFAULT `gen_random_uuid()` | Khóa chính bản ghi (UUID hoặc BIGINT tự tăng) |
| 2 | `ticket_code` | `text` | NOT NULL | Mã phiếu phản hồi/báo lỗi duy nhất (vd: FB-202612-0001) |
| 3 | `username` | `text` | Liên kết → DSNV(username), NOT NULL | Tên đăng nhập duy nhất của nhân viên (PK) |
| 4 | `user_role` | `text` | NOT NULL | Vai trò người gửi phiếu phản hồi |
| 5 | `route` | `text` | NOT NULL | Đường dẫn màn hình nơi người dùng gửi báo lỗi (vd: /pos, /kitchen) |
| 6 | `category` | `text` | NOT NULL | Phân loại ticket (api_error | runtime_crash | ux_confusion | feature_request | other) |
| 7 | `severity` | `text` | NOT NULL, DEFAULT `'medium'::text` | Mức độ nghiêm trọng (low | medium | high) |
| 8 | `status` | `text` | NOT NULL, DEFAULT `'open'::text` | Trạng thái xử lý (ai_audit_logs: previewed/confirmed/rejected/blocked; support_feedbacks: open/in_progress/resolved) |
| 9 | `title` | `text` | NOT NULL | Tiêu đề tóm tắt sự cố / góp ý |
| 10 | `user_message` | `text` | NOT NULL | Mô tả chi tiết từ nhân viên (đã lọc PII nhạy cảm) |
| 11 | `device_info` | `jsonb` | NOT NULL, DEFAULT `'{}'::jsonb` | Thông tin thiết bị / trình duyệt (JSONB) |
| 12 | `diagnostics` | `jsonb` | NOT NULL, DEFAULT `'{}'::jsonb` | Trạng thái cấu hình & kết nối tại thời điểm báo lỗi (JSONB) |
| 13 | `recent_errors` | `jsonb` | NOT NULL, DEFAULT `'[]'::jsonb` | Ring buffer tối đa 10 lỗi runtime gần nhất đã ẩn thông tin nhạy cảm (JSONB) |
| 14 | `chat_context` | `jsonb` | NOT NULL, DEFAULT `'[]'::jsonb` | Đoạn hội thoại AI ngay trước thời điểm tạo phiếu (JSONB) |
| 15 | `ai_meta` | `jsonb` | NOT NULL, DEFAULT `'{}'::jsonb` | Siêu dữ liệu phân loại hỗ trợ tự động (JSONB) |
| 16 | `admin_note` | `text` | NULL | Ghi chú xử lý từ Admin / Quản lý |
| 17 | `resolved_by` | `text` | NULL | Tài khoản đã xử lý đóng phiếu |
| 18 | `resolved_at` | `timestamptz` | NULL | Thời điểm hoàn tất xử lý ticket |
| 19 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 20 | `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian cập nhật cuối cùng (timestamptz UTC) |

#### Bảng `sepay_processed_transactions` — Đối soát Giao dịch Sepay VietQR (7 cột)

- **Mô tả:** Lưu mã giao dịch ngân hàng đã xử lý webhook để đảm bảo tính idempotent khi nhận chuyển khoản QR.
- **Khóa chính:** `tx_id`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `tx_id` | `text` | **PK**, NOT NULL | Mã giao dịch duy nhất từ ngân hàng / Sepay webhook |
| 2 | `gateway` | `text` | NULL | Ngân hàng tiếp nhận (vd: MBBank) |
| 3 | `account_number` | `text` | NULL | Số tài khoản thụ hưởng VietQR của quán |
| 4 | `transfer_amount` | `numeric` | NOT NULL, DEFAULT `0` | Số tiền khách chuyển khoản thành công (VNĐ) |
| 5 | `matched_invoice_id` | `text` | Liên kết → HOADON(IDHOADON) | Mã hóa đơn đã tự động gạch nợ |
| 6 | `matched_table_id` | `text` | NULL | Mã bàn được giải phóng sau khi nhận tiền |
| 7 | `processed_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Thời điểm hệ thống xử lý webhook thành công |

#### Bảng `app_settings` — Cấu hình Toàn hệ thống (4 cột)

- **Mô tả:** Lưu các cấu hình động dạng key-value JSONB (cấu hình AI, feature flags, mẫu in, VAT...).
- **Khóa chính:** `key`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `key` | `text` | **PK**, NOT NULL | Tên khóa cấu hình hệ thống (vd: ai_settings, feature_flags, store_profile...) |
| 2 | `value` | `jsonb` | NOT NULL | Giá trị cấu hình chi tiết dạng JSONB |
| 3 | `updated_by` | `uuid` | FK → auth.users(id) | UUID Supabase Auth của nhân viên chỉnh sửa lần cuối |
| 4 | `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian cập nhật cuối cùng (timestamptz UTC) |

#### Bảng `auth_otp_codes` — Mã xác thực OTP Đổi/Quên mật khẩu (12 cột)

- **Mô tả:** Quản lý mã OTP đã băm, thời hạn hết hiệu lực và giới hạn số lần nhập sai.
- **Khóa chính:** `username`

| STT | Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả nghiệp vụ |
|---:|---|---|---|---|
| 1 | `username` | `text` | **PK**, PK / Liên kết → DSNV(username), NOT NULL | Tên đăng nhập duy nhất của nhân viên (PK) |
| 2 | `email` | `text` | NULL | Thuộc tính `email` |
| 3 | `phone` | `text` | NULL | Thuộc tính `phone` |
| 4 | `method` | `text` | NOT NULL | Kênh gửi mã OTP (email | phone) |
| 5 | `otp_hash` | `text` | NOT NULL | Mã băm OTP bảo mật (không lưu plaintext) |
| 6 | `used_supabase_otp` | `boolean` | NOT NULL, DEFAULT `false` | Cờ đánh dấu sử dụng luồng OTP tích hợp Supabase Auth |
| 7 | `verified` | `boolean` | NOT NULL, DEFAULT `false` | Trạng thái mã OTP đã được xác thực hợp lệ hay chưa |
| 8 | `failed_attempts` | `integer` | NOT NULL, DEFAULT `0` | Số lần nhập sai OTP liên tiếp |
| 9 | `max_attempts` | `integer` | NOT NULL, DEFAULT `5` | Giới hạn số lần thử tối đa trước khi khóa mã (mặc định 5) |
| 10 | `expires_at` | `timestamptz` | NOT NULL | Thời điểm hết hạn tự động cho đơn QR chờ duyệt / mã OTP |
| 11 | `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian tạo bản ghi (timestamptz UTC) |
| 12 | `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Dấu thời gian cập nhật cuối cùng (timestamptz UTC) |

---

## 3. Stored Procedures (Functions), Indexes & Ràng buộc CHECK

### 3.1. Danh sách 9 PostgreSQL Functions

| Tên Function | Tham số & Kiểu trả về | Vai trò nghiệp vụ |
|---|---|---|
| `pos_pay_order` | `(payload jsonb) -> jsonb` | Thực thi thanh toán nguyên tử (ACID): tạo `HOADON` + `HOADONDETAIL`, cập nhật `pos_orders`, cộng điểm `KHACHHANG`, trừ tồn kho `NGUYENLIEU` theo BOM (`CAUHINH`) và ghi `KHO_LEDGER`. |
| `pos_cancel_invoice` | `(p_invoice_id text, p_reason text, p_staff_name text) -> jsonb` | Hủy hóa đơn an toàn kèm lý do, hoàn tồn kho nguyên liệu theo BOM và ghi nhận bút toán `HOAN_KHO_HUY_DON` vào `KHO_LEDGER`. |
| `pos_transfer_table_cart` | `(p_source_table_id text, p_target_table_id text, p_staff_id uuid) -> jsonb` | Chuyển/gộp bàn trên `pos_cart_drafts` và `pos_orders` trong một transaction duy nhất. |
| `expire_stale_qr_orders` | `() -> integer` | Tự động chuyển trạng thái các đơn QR chờ duyệt quá hạn `expires_at` sang `expired`. |
| `h2_parse_flexible_timestamptz` | `(p_raw text) -> timestamptz` | Chuẩn hóa nhiều định dạng ngày chuỗi (`DD/MM/YYYY`, `MM/DD/YYYY`, ISO) sang `timestamptz`. |
| `current_staff_role` | `() -> text` | Đọc vai trò hiện tại của nhân viên từ JWT `auth.jwt()` đối chiếu bảng `DSNV`. |
| `is_active_staff` | `() -> boolean` | Kiểm tra người dùng có phải nhân viên đang hoạt động hợp lệ không. |
| `is_cashier_or_higher` | `() -> boolean` | Kiểm tra quyền Thu ngân trở lên (Thu ngân, Quản lý, Admin). |
| `is_admin_or_manager` | `() -> boolean` | Kiểm tra quyền Quản trị / Quản lý để truy cập cấu hình, hóa đơn nhạy cảm, nhân sự. |

### 3.2. Các Ràng buộc CHECK quan trọng

- `KHO_LEDGER.loai_bien_dong`: `BAN_HANG_BOM`, `HOAN_KHO_HUY_DON`, `NHAP_KHO`, `XUAT_KHO`, `KIEM_KE`, `DIEU_CHINH`.
- `pos_orders.source`: `POS_COUNTER`, `QR_TABLE`.
- `pos_orders.order_status`: `awaiting_confirmation`, `accepted`, `rejected`, `completed`, `cancelled`, `expired`, `cancelled_by_customer`.
- `pos_orders.kitchen_status`: `queued`, `preparing`, `ready`, `served`.
- `pos_orders.payment_status`: `unpaid`, `paid`, `refunded`.
- `ai_audit_logs.source`: `rule`, `llm`, `fallback`; `ai_audit_logs.status`: `previewed`, `confirmed`, `rejected`, `blocked`.
- `support_feedbacks.category`: `api_error`, `runtime_crash`, `ux_confusion`, `feature_request`, `other`; `severity`: `low`, `medium`, `high`; `status`: `open`, `in_progress`, `resolved`.

### 3.3. Giải trình các cột tương thích ngược (Legacy Backward-Compatibility)

- **`DSBAN."Lịch sử  bàn"` (2 dấu cách, `jsonb`) & `"Lịch sử bàn"` (`text`):** Phát sinh trong quá trình chuyển đổi dữ liệu từ AppSheet/JSON ban đầu sang PostgreSQL; hệ thống giữ song song để các phiên bản báo cáo cũ không bị lỗi cột, dữ liệu nghiệp vụ mới ưu tiên chuẩn `jsonb` hoặc bảng `pos_orders`.
- **`HOADON."Trạng thái sự dụng bàn"` & `"Trạng thái sử dụng bàn"`:** Giữ lại cột cũ do lỗi chính tả trước đó nhằm tránh gãy các truy vấn/snapshot lịch sử; RPC `pos_pay_order` và mã nguồn mới ghi đồng bộ vào cột chuẩn chính tả `"Trạng thái sử dụng bàn"`.
- **Quan hệ `pos_orders` ↔ `HOADON` là `N : 1` (không phải `1 : 1`):** Một khách tại bàn có thể đặt nhiều lượt đơn QR/POS (`pos_orders`), khi thanh toán tất toán chung vào 1 hóa đơn `HOADON` (`pos_orders.invoice_id` có thể trùng trên các lượt đơn cùng bàn).

---

## 4. Tổng quan Bộ dữ liệu Báo cáo 90 ngày & Hướng dẫn Tái lập

### 4.1. Thống kê bộ dữ liệu chuẩn đã nạp trên DB báo cáo (`qhvgvoisewsssoouuinq`)

| Nhóm dữ liệu | Bảng | Số lượng bản ghi | Ghi chú đối soát |
|---|---|---:|---|
| Danh mục gốc | `DMHH` / `DSBAN` / `NGUYENLIEU` / `CAUHINH` | `53` / `24` / `52` / `96` | Giữ nguyên menu thực tế, chuẩn hóa đủ `Khu vực` bàn và công thức BOM đầy đủ đơn vị quy đổi |
| Nhân sự & CRM | `DSNV` / `KHACHHANG` | `7` / `18` | Giữ nguyên 4 tài khoản đăng nhập cũ + 3 nhân sự vận hành; 18 khách hàng sạch, **sai lệch Tổng chi tiêu vs Hóa đơn = 0đ** |
| Bán hàng 90 ngày | `HOADON` / `HOADONDETAIL` / `sepay_processed_transactions` | `386` / `978` / `128` | Phủ liên tục **90/90 ngày** tính tới hôm nay (`17/12/2026`), gồm 11 hóa đơn hủy đối soát & doanh thu hôm nay `544.000đ` |
| Kho & Kiểm kê | `NHACUNGCAP` / `NHAPXUATKHO` / `KIEMKEKHO` / `KHO_LEDGER` | `6` / `36` / `12` / `251` | Đủ 24 phiếu nhập + 12 phiếu xuất + 12 kỳ kiểm kê, sổ cái khớp chuỗi tới tồn kho hiện tại |
| Vận hành Realtime & AI | `pos_orders` / `ai_audit_logs` / `support_feedbacks` / `app_settings` | `33` / `48` / `6` / `12` | Có sẵn 3 đơn đang mở hôm nay (1 đơn QR chờ duyệt, 1 đơn đang pha chế KDS, 1 đơn sẵn sàng) |

### 4.2. Hướng dẫn tự động Backup & Tái lập dữ liệu trước ngày Bảo vệ

Trước ngày bảo vệ Thực tập hoặc Đồ án Tốt nghiệp, để biểu đồ luôn phủ kín **90 ngày tính đúng tới ngày báo cáo**, chạy 1 lệnh duy nhất:

```bash
npm run db:seed:internship
```

Script [seed-internship-complete.mjs](../../scripts/db/seed-internship-complete.mjs) sẽ tự động:

1. Kiểm tra `.env.local` và **chặn cứng** mọi thao tác nếu phát hiện trỏ nhầm sang DB Production của quán thực tế.
2. Tự động **backup toàn bộ 19 bảng** hiện tại ra `backups/pre-seed-internship-<timestamp>.json`.
3. Giữ nguyên tài khoản đăng nhập, thực đơn, bàn và cấu hình hệ thống; làm sạch và nạp lại bộ dữ liệu 90 ngày tính lùi từ đúng ngày chạy.
4. Chạy bộ **kiểm toán tự động** (0 FK mồ côi, 0 sai lệch tổng chi tiêu khách hàng, doanh thu hôm nay > 0) trước khi báo hoàn tất.

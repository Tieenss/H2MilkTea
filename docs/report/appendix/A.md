# Phụ lục A. Từ điển dữ liệu 15 bảng (Đã chuẩn hóa theo SQL Schema)

Đã đối chiếu trực tiếp với `supabase/staging_schema_init.sql` và 7 tệp `supabase/migrations/*.sql` (V12): chuẩn hóa kiểu `jsonb`, `_RowNumber` (`text`), `numeric`, tên cột `"Lịch sử  bàn"` và phân biệt rõ ràng buộc SQL với ràng buộc logic tầng ứng dụng.

## A.1. DMHH (Danh mục hàng hóa — 53 bản ghi mẫu khởi tạo)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng tương thích đồng bộ dữ liệu bảng |
| 2 | `IDSP` | `TEXT` | PK, NOT NULL | Mã định danh duy nhất của sản phẩm (VD: SP001–SP053) |
| 3 | `Tên sản phẩm` | `TEXT` | NOT NULL | Tên thương mại hiển thị trên POS, QR Menu và hóa đơn |
| 4 | `Hình ảnh` | `TEXT` | NULL | Đường dẫn URL ảnh minh họa sản phẩm |
| 5 | `Loại sản phẩm` | `TEXT` | NOT NULL | Phân nhóm danh mục (11 nhóm: Trà sữa, Cà phê, Trà, Nước ép, Sữa chua, Sinh tố, Ăn vặt, Bánh ngọt...) |
| 6 | `Đơn vị tính` | `TEXT` | NOT NULL | Đơn vị bán hàng mặc định (Ly, Cốc, Đĩa, Phần) |
| 7 | `Giá vốn` | `NUMERIC(12,2)` | DEFAULT 0, >= 0 | Giá vốn ước tính phục vụ tính lợi nhuận gộp |
| 8 | `Đơn giá` | `NUMERIC(12,2)` | NOT NULL, >= 0 | Giá bán niêm yết cơ sở (áp dụng cho Size M chuẩn) |
| 9 | `Mô tả` | `TEXT` | NULL | Mô tả hương vị hoặc thành phần hiển thị trên QR Menu |
| 10 | `Trạng thái` | `TEXT` | NOT NULL | Trạng thái kinh doanh (Hoạt động, Đang bán, Tạm hết) |
| 11 | `Lịch sử bán` | `jsonb` | NULL | Chuỗi ghi chú thống kê lượt bán phục vụ sắp xếp nhanh |
## A.2. DSBAN (Danh sách bàn phục vụ — 4 khu vực linh hoạt: 16 mã bàn Cloud DB vận hành / 24 mã bàn seed kiểm thử)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng tương thích bảng dữ liệu |
| 2 | `IDBAN` | `TEXT` | PK, NOT NULL | Mã định danh bàn duy nhất (VD: BAN001, SOFA01, Khách mua về) |
| 3 | `Tên bàn` | `TEXT` | NOT NULL | Tên hiển thị trên sơ đồ POS và đầu trang QR khách hàng |
| 4 | `Sức chứa tối đa` | `numeric` | DEFAULT 4, > 0 | Số lượng khách tối đa phục vụ tại bàn |
| 5 | `Trạng thái` | `TEXT` | NOT NULL | Trạng thái vận hành (Trống, Đang hoạt động, Đang sử dụng, Bảo trì, Ngừng hoạt động) |
| 6 | `Lịch sử  bàn` | `jsonb` | NULL | Nhật ký sử dụng bàn theo các lượt phục vụ |
| 7 | `Khu vực` | `TEXT` | NULL (Migration #7) | Phân khu vực bàn (Phòng hát, Quầy, Vườn, Mang về hoặc tùy chỉnh) |
## A.3. DSNV (Danh sách nhân viên — 2 tài khoản mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng nhân sự |
| 2 | `username` | `TEXT` | PK, NOT NULL, UNIQUE | Tên đăng nhập định danh nhân viên trong hệ thống |
| 3 | `password` | `TEXT` | NOT NULL | Mật khẩu xác thực (được API /api/db GET ẩn tuyệt đối khi truy vấn) |
| 4 | `Họ và Tên` | `TEXT` | NOT NULL | Họ tên đầy đủ in trên hóa đơn và nhật ký AI |
| 5 | `Chức vụ` | `TEXT` | NULL | Chức danh công việc (Quản lý, Thu ngân, Pha chế) |
| 6 | `Phòng` | `TEXT` | NULL | Bộ phận làm việc tại cửa hàng |
| 7 | `Phân quyền` | `TEXT` | NOT NULL | 5 vai trò RBAC (`Admin/Giám đốc`, `Quản lý`, `Thu ngân/Nhân viên POS`, `Pha chế/Bếp`, `Khách QR`) |
| 8 | `Email` | `TEXT` | NULL | Địa chỉ thư điện tử liên kết phiên Supabase Auth |
| 9 | `Image` | `TEXT` | NULL | Ảnh đại diện tài khoản |
| 10 | `Quyền View` | `TEXT` | NULL | Chuỗi cấu hình các màn hình được phép hiển thị |
| 11 | `Số điện thoại` | `TEXT` | NULL | Số điện thoại liên hệ của nhân viên |
| 12 | `Địa chỉ` | `TEXT` | NULL | Địa chỉ cư trú |
| 13 | `Ngày sinh` | `TEXT` | NULL | Ngày tháng năm sinh |
| 14 | `Ngày vào làm` | `TEXT` | NULL | Thời điểm bắt đầu làm việc tại quán |
| 15 | `Ghi chú` | `TEXT` | NULL | Ghi chú quản lý ca làm việc hoặc hồ sơ |
## A.4. KHACHHANG (Khách hàng thành viên — 10 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng |
| 2 | `IDKHACHHANG` | `TEXT` | PK, NOT NULL | Mã định danh khách hàng thành viên |
| 3 | `Tên khách hàng` | `TEXT` | NOT NULL | Họ tên khách hàng |
| 4 | `Số điện thoại` | `TEXT` | NULL | Số điện thoại dùng để tra cứu nhanh tại quầy POS |
| 5 | `Email` | `TEXT` | NULL | Thư điện tử khách hàng |
| 6 | `Địa chỉ` | `TEXT` | NULL | Địa chỉ giao hàng / liên hệ |
| 7 | `Ngày sinh` | `TEXT` | NULL | Ngày sinh phục vụ ưu đãi sinh nhật |
| 8 | `Giới tính` | `TEXT` | NULL | Giới tính khách hàng |
| 9 | `Loại khách hàng` | `TEXT` | NOT NULL | Hạng thẻ thành viên (Khách thường 0%, Khách VIP 10% từ 20tr, Khách kim cương 20% từ 50tr; kiến nghị điều chỉnh 1tr/3tr) |
| 10 | `Điểm tích lũy` | `NUMERIC(12,2)` | DEFAULT 0 | Số điểm thưởng hiện có sau các giao dịch thanh toán |
| 11 | `Tổng chi tiêu` | `NUMERIC(12,2)` | DEFAULT 0 | Tổng doanh số tích lũy để xét nâng hạng thẻ |
| 12 | `Lần mua cuối` | `TEXT` | NULL | Thời điểm phát sinh giao dịch gần nhất |
| 13 | `Ghi chú` | `TEXT` | NULL | Ghi chú thói quen/khẩu vị quen thuộc của khách |
| 14 | `Trạng thái` | `TEXT` | NULL | Trạng thái thẻ thành viên (Hoạt động / Khóa) |
| 15 | `Ngày tạo` | `TEXT` | NULL | Thời điểm khởi tạo hồ sơ |
| 16 | `Ngày cập nhật` | `TEXT` | NULL | Thời điểm cập nhật điểm/chi tiêu gần nhất |
| 17 | `Hóa đơn liên quan` | `jsonb` | NULL | Danh sách mã hóa đơn đã gắn với khách hàng |
| 18 | `Ưu đãi hiện tại` | `jsonb` | NULL | Mô tả quyền lợi giảm giá đang được hưởng |
## A.5. HOADON (Hóa đơn bán hàng chính — 9 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng |
| 2 | `IDHOADON` | `TEXT` | PK, NOT NULL | Mã hóa đơn duy nhất (VD: INV...) |
| 3 | `IDBAN` | `TEXT` | FK logic -> DSBAN(IDBAN) | Mã bàn phát sinh hóa đơn hoặc Khách mua về |
| 4 | `Nhân viên` | `TEXT` | FK -> DSNV (logic) | Tên hoặc tài khoản nhân viên thực hiện thanh toán |
| 5 | `Khách hàng` | `TEXT` | FK -> KHACHHANG (logic) | Tên khách hàng thành viên hoặc Khách lẻ |
| 6 | `Ngày` | `TEXT` | NOT NULL | Thời điểm lập hóa đơn (MM/DD/YYYY HH24:MI:SS) |
| 7 | `Tổng tiền` | `NUMERIC(12,2)` | NOT NULL, DEFAULT 0 | Tổng giá trị thanh toán cuối cùng của hóa đơn |
| 8 | `VAT` | `NUMERIC(12,2)` | DEFAULT 0 | Thuế giá trị gia tăng (mặc định TẮT `0%`, chỉ bật khi cấu hình thủ công) |
| 9 | `Giảm giá` | `NUMERIC(12,2)` | DEFAULT 0 | Tổng tiền chiết khấu hạng thẻ hoặc giảm thêm |
| 10 | `Khách trả` | `NUMERIC(12,2)` | DEFAULT 0 | Số tiền khách hàng thực tế đưa tại quầy |
| 11 | `Tiền thừa` | `NUMERIC(12,2)` | DEFAULT 0 | Tiền trả lại cho khách |
| 12 | `Ghi chú` | `TEXT` | NULL | Ghi chú hóa đơn hoặc lưu vết [ĐÃ HỦY] kèm lý do khi Soft Delete |
| 13 | `Trạng thái` | `TEXT` | NOT NULL | Trạng thái tài chính (Đã thanh toán, Ghi nợ, Đã hủy) |
| 14 | `Trạng thái sự dụng bàn` | `TEXT` | NULL | Tình trạng sử dụng bàn khi xuất đơn (Đã trả bàn, Tại bàn, Mang về) |
| 15 | `Loại thanh toán` | `TEXT` | NOT NULL | Kênh thanh toán (Tiền mặt, Chuyển khoản) |
| 16 | `Hóa đơn chi tiết` | `jsonb` | NULL | Chuỗi liệt kê nhanh các mã dòng IDHOADONDETAIL liên kết |
| 17 | `idempotency_key` | `TEXT` | UNIQUE (partial index) (Migration #4) | Khóa chống thanh toán trùng lặp khi bấm đúp hoặc retry mạng |
## A.6. HOADONDETAIL (Chi tiết dòng hóa đơn — 25 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng |
| 2 | `IDHOADONDETAIL` | `TEXT` | PK, NOT NULL | Mã định danh duy nhất của từng dòng món trong hóa đơn |
| 3 | `IDHOADON` | `TEXT` | FK logic -> HOADON(IDHOADON), NOT NULL | Tham chiếu hóa đơn mẹ |
| 4 | `IDSP` | `TEXT` | FK logic -> DMHH(IDSP), NOT NULL | Tham chiếu mã sản phẩm trong thực đơn |
| 5 | `Tên sản phẩm` | `TEXT` | NOT NULL | Tên món lưu cứng tại thời điểm bán (tránh biến động khi đổi menu) |
| 6 | `Đơn vị tính` | `TEXT` | DEFAULT 'Cái' | Đơn vị bán của món |
| 7 | `Đơn giá` | `NUMERIC(12,2)` | NOT NULL | Đơn giá đã bao gồm phụ phí Size L và Topping tại thời điểm bán |
| 8 | `Số lượng` | `NUMERIC(12,2)` | NOT NULL, > 0 | Số lượng ly/phần khách mua |
| 9 | `Thành tiền` | `NUMERIC(12,2)` | NOT NULL | Giá trị dòng hàng (Đơn giá * Số lượng) |
| 10 | `Ghi chú` | `TEXT` | NULL | Ghi chú pha chế chi tiết (Size, % đường, % đá, danh sách topping) |
## A.7. NGUYENLIEU (Danh mục nguyên vật liệu — 52 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng |
| 2 | `IDNguyenLieu` | `TEXT` | PK, NOT NULL | Mã nguyên liệu (NVL001–NVL052) |
| 3 | `Tên nguyên liệu` | `TEXT` | NOT NULL | Tên nguyên vật liệu (Trà đen, Sữa đặc, Trân châu đen, Đường nước...) |
| 4 | `Đơn vị tính` | `TEXT` | NOT NULL | Đơn vị nhập kho lớn (Kg, Hộp 1L, Lon, Thùng) |
| 5 | `Ghi chú` | `TEXT` | NULL | Mô tả quy cách bảo quản hoặc xuất xứ |
| 6 | `Số lượng cảnh báo` | `NUMERIC(12,2)` | DEFAULT 0 | Ngưỡng tồn kho tối thiểu để hệ thống phát cảnh báo sắp hết hàng |
| 7 | `Đơn vị cơ sở` | `TEXT` | NOT NULL | Đơn vị pha chế nhỏ nhất (Gram, Ml, Cái) |
| 8 | `Hệ số quy đổi` | `NUMERIC(12,2)` | NOT NULL, > 0 | Tỷ lệ quy đổi từ Đơn vị tính sang Đơn vị cơ sở (VD: 1 Kg = 1000 Gram) |
## A.8. CAUHINH (Cấu hình định mức công thức BOM — 18 định mức chuẩn Cloud DB / 4 dòng seed JSON tĩnh)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `_RowNumber` | `text` | NULL | Số thứ tự dòng |
| 2 | `IDCauHinh` | `TEXT` | PK, NOT NULL | Mã dòng định mức BOM (CFG001–CFG004...) |
| 3 | `IDSP` | `TEXT` | FK logic -> DMHH(IDSP), NOT NULL | Mã đồ uống áp dụng công thức |
| 4 | `IDNguyenLieu` | `TEXT` | FK logic -> NGUYENLIEU(IDNguyenLieu), NOT NULL | Mã nguyên liệu thành phần |
| 5 | `Tên sản phẩm` | `TEXT` | NULL | Tên sản phẩm tham chiếu nhanh |
| 6 | `Tên nguyên liệu` | `TEXT` | NULL | Tên nguyên liệu tham chiếu nhanh |
| 7 | `Số lượng cần` | `NUMERIC(12,4)` | NOT NULL | Lượng nguyên liệu tiêu hao cho 01 đơn vị sản phẩm |
| 8 | `Đơn vị sử dụng` | `TEXT` | NULL | Đơn vị đo dùng khi định lượng (Gram, Ml) |
| 9 | `Đơn vị gốc` | `TEXT` | NULL | Đơn vị nhập kho của nguyên liệu |
| 10 | `Hệ số quy đổi` | `NUMERIC(12,2)` | DEFAULT 1 | Hệ số chuyển đổi phục vụ quy trừ tồn kho |
| 11 | `Số lượng quy đổi` | `NUMERIC(12,4)` | DEFAULT 0 | Lượng tiêu hao đã quy đổi về đơn vị gốc để tính giá vốn (COGS) |
| 12 | `Ghi chú` | `TEXT` | NULL | Ghi chú tỷ lệ điều chỉnh theo size |
| 13 | `Trạng thái` | `TEXT` | DEFAULT 'Hoạt động' | Trạng thái hiệu lực của định mức |
| 14 | `Ngày tạo` | `TEXT` | NULL | Thời điểm tạo công thức |
| 15 | `Ngày cập nhật` | `TEXT` | NULL | Thời điểm chỉnh sửa định mức gần nhất |
| 16 | `Loại cấu hình` | `TEXT` | NULL | Phân loại định mức (tiêu chuẩn / bổ sung) |
## A.9. NHAPXUATKHO (Phiếu nhập xuất kho — 3 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `IDGiaoDich` | `TEXT` | PK, NOT NULL | Mã phiếu giao dịch kho (GD001–GD003) |
| 2 | `LoaiGiaoDich` | `TEXT` | NOT NULL | Phân loại phiếu (Nhập kho hoặc Xuất kho) |
| 3 | `NgayGiaoDich` | `TEXT` | NOT NULL | Ngày lập chứng từ nhập/xuất |
| 4 | `NhaCungCap` | `TEXT` | FK -> NHACUNGCAP (logic) | Mã hoặc tên nhà cung cấp đối với phiếu nhập |
| 5 | `NhanVienThucHien` | `TEXT` | FK -> DSNV (logic) | Nhân viên/Quản lý lập và xác nhận phiếu |
| 6 | `GhiChu` | `TEXT` | NULL | Lý do nhập hàng, xuất hủy hoặc xuất sử dụng |
| 7 | `TongTien` | `NUMERIC(12,2)` | DEFAULT 0 | Tổng giá trị hàng hóa trên chứng từ kho |
| 8 | `TrangThai` | `TEXT` | NOT NULL | Trạng thái xử lý phiếu (Hoàn thành, Chờ duyệt) |
| 9 | `ChiTiet` | `jsonb` | NULL | Danh sách chi tiết từng nguyên liệu, số lượng và đơn giá nhập |
## A.10. KIEMKEKHO (Biên bản kiểm kê tồn kho — 3 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `IDKiemKe` | `TEXT` | PK, NOT NULL | Mã phiếu kiểm kê (KK001–KK003) |
| 2 | `NgayKiemKe` | `TEXT` | NOT NULL | Thời điểm chốt số liệu kiểm đếm thực tế |
| 3 | `LoaiKiemKe` | `TEXT` | NOT NULL | Hình thức kiểm kê (Định kỳ hoặc Đột xuất) |
| 4 | `NhanVienThucHien` | `TEXT` | FK -> DSNV (logic) | Người chủ trì kiểm kê cuối ca/cuối tháng |
| 5 | `TrangThai` | `TEXT` | NOT NULL | Trạng thái biên bản (Hoàn thành, Đang thực hiện) |
| 6 | `GhiChu` | `TEXT` | NULL | Giải trình chênh lệch giữa tồn sổ sách và tồn thực tế |
| 7 | `TongMatHang` | `numeric` | DEFAULT 0 | Số mặt hàng nguyên liệu được kiểm đếm |
| 8 | `TongGiaTri` | `NUMERIC(12,2)` | DEFAULT 0 | Tổng giá trị tồn kho ghi nhận tại kỳ kiểm kê |
| 9 | `ChiTiet` | `jsonb` | NULL | Chi tiết đối chiếu số lượng lý thuyết, thực tế và mức chênh lệch từng NVL |
## A.11. NHACUNGCAP (Danh sách nhà cung cấp — 3 bản ghi mẫu)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `IDNhaCungCap` | `TEXT` | PK, NOT NULL | Mã định danh nhà cung cấp (NCC001–NCC003) |
| 2 | `TenNhaCungCap` | `TEXT` | NOT NULL | Tên pháp nhân/đối tác cung ứng nguyên liệu |
| 3 | `MaSoThue` | `TEXT` | NULL | Mã số thuế doanh nghiệp đối tác |
| 4 | `DiaChi` | `TEXT` | NULL | Địa chỉ kho/trụ sở nhà cung cấp |
| 5 | `SoDienThoai` | `TEXT` | NULL | Số điện thoại liên hệ chính |
| 6 | `Email` | `TEXT` | NULL | Email nhận đơn đặt hàng |
| 7 | `NguoiDaiDien` | `TEXT` | NULL | Nhân sự phụ trách giao dịch |
| 8 | `SoDienThoaiLienHe` | `TEXT` | NULL | Số điện thoại trực tiếp của người đại diện |
| 9 | `EmailLienHe` | `TEXT` | NULL | Email người đại diện |
| 10 | `NgayHopTac` | `TEXT` | NULL | Ngày bắt đầu ký hợp tác cung ứng |
| 11 | `TrangThai` | `TEXT` | NOT NULL | Trạng thái hợp tác (Đang hợp tác / Ngừng) |
| 12 | `GhiChu` | `TEXT` | NULL | Điều khoản giao nhận, công nợ |
| 13 | `DanhGia` | `numeric` | DEFAULT 5 | Điểm đánh giá chất lượng và đúng hẹn |
| 14 | `ThoiGianGiaoHang` | `TEXT` | NULL | Thời gian giao hàng trung bình |
| 15 | `PhuongThucThanhToan` | `TEXT` | NULL | Hình thức thanh toán (Tiền mặt / Chuyển khoản / Công nợ) |
| 16 | `LichSuDatHang` | `jsonb` | NULL | Chuỗi lưu vết các đợt nhập hàng trước đó |
## A.12. pos_orders (Đơn hàng hợp nhất POS & QR Realtime — Migration #1 & #5)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `id` | `UUID` | PK, DEFAULT gen_random_uuid() | Định danh duy nhất của đơn hàng trên hàng đợi Realtime |
| 2 | `source` | `TEXT` | NOT NULL, CHECK ('POS_COUNTER', 'QR_TABLE') | Phân biệt đơn tạo từ quầy thu ngân hay từ khách quét mã QR |
| 3 | `table_id` | `TEXT` | FK logic -> DSBAN(IDBAN), NOT NULL | Mã bàn gắn với đơn hàng |
| 4 | `table_name` | `TEXT` | NOT NULL | Tên bàn hiển thị tại màn hình KDS và hộp thư POS |
| 5 | `employee` | `TEXT` | NULL | Nhân viên tạo đơn (nếu là POS_COUNTER) |
| 6 | `items` | `JSONB` | NOT NULL, CHECK (array_length > 0) | Mảng JSON danh sách món kèm tùy chọn size, đường, đá, topping, giá chuẩn |
| 7 | `subtotal` | `NUMERIC(12,2)` | NOT NULL, DEFAULT 0, >= 0 | Tạm tính trước thuế/chiết khấu |
| 8 | `vat_amount` | `NUMERIC(12,2)` | NOT NULL, DEFAULT 0, >= 0 | Tiền thuế VAT |
| 9 | `total_amount` | `NUMERIC(12,2)` | NOT NULL, DEFAULT 0, >= 0 | Tổng giá trị đơn hàng |
| 10 | `notes` | `TEXT` | NOT NULL, DEFAULT '' | Ghi chú chung của cả đơn hàng |
| 11 | `order_status` | `TEXT` | NOT NULL, CHECK (7 trạng thái) | Vòng đời duyệt: awaiting_confirmation, accepted, rejected, completed, cancelled, expired, cancelled_by_customer |
| 12 | `kitchen_status` | `TEXT` | NOT NULL, CHECK (4 trạng thái) | Tiến độ pha chế KDS: queued, preparing, ready, served |
| 13 | `payment_status` | `TEXT` | NOT NULL, DEFAULT 'unpaid' | Trạng thái thanh toán (unpaid, paid, refunded) |
| 14 | `payment_method` | `TEXT` | NULL | Phương thức thanh toán ghi nhận khi hoàn tất |
| 15 | `invoice_id` | `TEXT` | NULL | Mã hóa đơn HOADON.IDHOADON sau khi thanh toán |
| 16 | `tracking_token` | `TEXT` | UNIQUE | Mã bảo mật cho phép khách QR theo dõi tiến độ đơn mà không cần đăng nhập |
| 17 | `idempotency_key` | `TEXT` | NOT NULL, UNIQUE | Khóa chống gửi trùng đơn hàng khi mạng di động không ổn định |
| 18 | `rejection_reason` | `TEXT` | NULL | Lý do từ chối đơn hoặc từ chối hủy đơn hiển thị cho khách |
| 19 | `accepted_by` | `TEXT` | NULL | Thu ngân/Admin đã duyệt nhận đơn QR |
| 20 | `status_version` | `INTEGER` | NOT NULL, DEFAULT 1 | Số phiên bản khóa lạc quan chống duyệt đúp trên nhiều máy POS |
| 21 | `expires_at` | `TIMESTAMPTZ` | NULL (Migration #5) | Thời điểm tự động hết hạn nếu đơn QR chờ duyệt quá lâu |
| 22 | `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Thời điểm tạo đơn |
| 23 | `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Thời điểm cập nhật trạng thái gần nhất |
## A.13. pos_cart_drafts (Giỏ hàng tạm đồng bộ đa thiết bị — Migration #2)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `table_id` | `TEXT` | PK, NOT NULL | Mã bàn phục vụ (mỗi bàn có tối đa 01 giỏ nháp đang hoạt động) |
| 2 | `cart` | `JSONB` | NOT NULL, DEFAULT '[]', CHECK (array) | Mảng JSON các món đang chọn trên bàn |
| 3 | `selected_customer` | `JSONB` | NULL | Thông tin khách hàng thành viên đang gắn với bàn |
| 4 | `version` | `BIGINT` | NOT NULL, DEFAULT 1 | Bộ đếm phiên bản OCC tăng tuần tự để phát hiện xung đột ghi đè (HTTP 409) |
| 5 | `updated_by` | `UUID` | FK -> auth.users(id) | UUID nhân viên thao tác chỉnh sửa giỏ hàng gần nhất |
| 6 | `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Thời điểm đồng bộ giỏ hàng gần nhất |
## A.14. app_settings (Cấu hình hệ thống tập trung — Migration #3)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `key` | `TEXT` | PK, NOT NULL | Tên khóa cấu hình (VD: ai_assistant_enabled, store_custom_faq, store_custom_aliases, store_custom_rag_chunks) |
| 2 | `value` | `JSONB` | NOT NULL | Giá trị cấu hình dạng JSON linh hoạt |
| 3 | `updated_by` | `UUID` | FK -> auth.users(id) | UUID Quản trị viên thay đổi cấu hình gần nhất |
| 4 | `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Thời điểm cập nhật cấu hình |
## A.15. ai_audit_logs (Nhật ký kiểm toán Trợ lý AI — Migration #6)

| STT | Tên trường | Kiểu dữ liệu (SQL) | Khóa / Ràng buộc | Mô tả nghiệp vụ |
|---|---|---|---|---|
| 1 | `id` | `UUID` | PK, DEFAULT gen_random_uuid() | Định danh duy nhất của lượt tương tác AI |
| 2 | `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT now() | Thời điểm phát sinh yêu cầu AI (có chỉ mục giảm dần) |
| 3 | `staff_id` | `TEXT` | NULL | Mã nhân viên gửi lệnh (dùng trong RLS chính sách cập nhật của nhân viên) |
| 4 | `staff_name` | `TEXT` | NULL | Họ tên nhân viên gửi lệnh |
| 5 | `staff_role` | `TEXT` | NULL | Vai trò nhân viên tại thời điểm ra lệnh |
| 6 | `raw_message` | `TEXT` | NOT NULL | Nguyên văn câu lệnh văn bản hoặc giọng nói nhân viên nhập |
| 7 | `parsed_action` | `JSONB` | NOT NULL, DEFAULT '{}' | Cấu trúc hành động, danh sách món, bàn hoặc vi phạm do AI bóc tách |
| 8 | `source` | `TEXT` | NOT NULL, CHECK ('rule', 'llm', 'fallback') | Tầng xử lý thực tế đã giải quyết yêu cầu |
| 9 | `status` | `TEXT` | NOT NULL, CHECK ('previewed', 'confirmed', 'rejected', 'blocked') | Trạng thái phê duyệt: mới xem trước, đã xác nhận vào giỏ, đã hủy hoặc bị Guardrail chặn |
| 10 | `blocked_reason` | `TEXT` | NULL | Lý do chặn nếu vi phạm quy tắc an toàn / Prompt Injection |
| 11 | `latency_ms` | `INTEGER` | DEFAULT 0 | Tổng thời gian xử lý phía máy chủ tính theo mili-giây |
| 12 | `model_name` | `TEXT` | NULL | Tên mô hình LLM sử dụng (VD: gemini-2.5-flash nếu qua Tầng 2) |
| 13 | `prompt_version` | `TEXT` | NULL | Phiên bản bộ luật/prompt phục vụ đối chiếu đánh giá chất lượng |

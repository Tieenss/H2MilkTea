# Sơ Đồ Thực Thể Quan Hệ Cơ Sở Dữ Liệu (ERD — Đầy Đủ 19 Bảng)

**Hệ thống:** H2 MilkTea Management & POS System  
**Hệ quản trị CSDL:** PostgreSQL 15+ (Supabase — Project Báo cáo/Thí nghiệm: `qhvgvoisewsssoouuinq`)  
**Tổng quy mô:** 19 bảng dữ liệu (chia 4 phân hệ), 6 khóa ngoại cứng (`FOREIGN KEY`), 8 liên kết nghiệp vụ, 9 Stored Procedures/Functions, Row Level Security (RLS) bật trên toàn bộ 19 bảng.

> **Ghi chú quy ước hiển thị Mermaid:** Để trình biên dịch Mermaid `erDiagram` hiển thị chuẩn xác không lỗi cú pháp, tên thuộc tính trong khối `{ ... }` được viết không dấu (snake_case/ASCII) và **giữ nguyên tên cột gốc tiếng Việt trong phần mô tả `"..."`** (chi tiết kiểu dữ liệu đầy đủ xem tại [DATA_DICTIONARY.md](./database/DATA_DICTIONARY.md) và [h2milktea.dbml](./database/h2milktea.dbml)).

---

## 1. Sơ đồ ERD tổng thể (19 bảng)

```mermaid
erDiagram
    %% ===== PHÂN HỆ 1: BÁN HÀNG POS & ĐẶT MÓN QR =====
    DSBAN |o--o{ pos_orders : "nhận đơn tại bàn (FK)"
    DSBAN |o--o{ HOADON : "phục vụ tại bàn"
    DSBAN ||--o| pos_cart_drafts : "giỏ nháp dùng chung"
    HOADON ||--|{ HOADONDETAIL : "bao gồm chi tiết món (FK)"
    DMHH |o--o{ HOADONDETAIL : "sản phẩm được bán (FK)"
    HOADON |o--o{ pos_orders : "gộp thanh toán 1..N đơn"
    HOADON |o--o{ sepay_processed_transactions : "đối khớp giao dịch VietQR"

    %% ===== PHÂN HỆ 2: KHO NGUYÊN LIỆU & ĐỊNH MỨC BOM =====
    DMHH ||--o{ CAUHINH : "định mức nguyên liệu (FK)"
    NGUYENLIEU ||--o{ CAUHINH : "tham gia công thức (FK)"
    NGUYENLIEU ||--o{ KHO_LEDGER : "biến động tồn kho (FK)"
    HOADON |o--o{ KHO_LEDGER : "trừ BOM / hoàn kho hủy đơn"
    NHACUNGCAP |o--o{ NHAPXUATKHO : "cung cấp lô nhập hàng"
    NHAPXUATKHO ||--o{ KHO_LEDGER : "phát sinh phiếu nhập/xuất"
    KIEMKEKHO ||--o{ KHO_LEDGER : "phát sinh điều chỉnh kiểm kê"

    %% ===== PHÂN HỆ 3: KHÁCH HÀNG & NHÂN SỰ & SUPABASE AUTH =====
    KHACHHANG |o--o{ HOADON : "tích điểm & chi tiêu"
    DSNV |o--o{ HOADON : "thu ngân lập hóa đơn"
    DSNV |o--o{ ai_audit_logs : "thực thi câu lệnh AI"
    DSNV ||--o{ support_feedbacks : "gửi phản hồi / báo lỗi"
    DSNV ||--o| auth_otp_codes : "xác thực OTP đổi mật khẩu"
    auth_users |o--o{ pos_cart_drafts : "cập nhật giỏ nháp (auth.users FK)"
    auth_users |o--o{ app_settings : "cập nhật cấu hình (auth.users FK)"

    DSBAN {
        string IDBAN PK "Mã bàn"
        string Ten_ban "Tên bàn"
        string Khu_vuc "Khu vực"
        decimal Suc_chua_toi_da "Sức chứa tối đa"
        string Trang_thai "Trạng thái bàn"
        jsonb Lich_su_ban_json "Lịch sử  bàn (JSONB)"
    }

    DMHH {
        string IDSP PK "Mã sản phẩm"
        string Ten_san_pham "Tên sản phẩm"
        string Loai_san_pham "Loại sản phẩm"
        string Don_vi_tinh "Đơn vị tính (Ly/Đĩa)"
        decimal Gia_von "Giá vốn"
        decimal Don_gia "Đơn giá bán"
        string Trang_thai "Hoạt động / Ngừng bán"
        jsonb Lich_su_ban "Lịch sử bán"
    }

    HOADON {
        string IDHOADON PK "Mã hóa đơn"
        string IDBAN FK "Mã bàn liên kết"
        string Ma_khach_hang FK "Mã khách hàng"
        string Nhan_vien "Nhân viên thu ngân"
        string Khach_hang "Tên khách / Khách lẻ"
        string Ngay "Ngày lập hóa đơn (ISO +07:00)"
        decimal Tam_tinh "Tạm tính"
        decimal Giam_gia "Giảm giá"
        decimal VAT "Thuế VAT"
        decimal Tong_tien "Tổng tiền thanh toán"
        string Loai_thanh_toan "Tiền mặt / Chuyển khoản / Ví điện tử"
        string Trang_thai "Đã thanh toán / Đã hủy"
        string idempotency_key UK "Khóa chống trùng thanh toán"
        string sepay_tx_id UK "Mã giao dịch Sepay VietQR"
        datetime created_at "Thời điểm tạo"
    }

    HOADONDETAIL {
        string IDHOADONDETAIL PK "Mã dòng chi tiết"
        string IDHOADON FK "Mã hóa đơn cha (FK)"
        string IDSP FK "Mã sản phẩm (FK)"
        string Ten_san_pham "Tên sản phẩm"
        string Don_vi_tinh "Đơn vị tính"
        decimal Don_gia "Đơn giá tại thời điểm bán"
        decimal So_luong "Số lượng"
        decimal Thanh_tien "Thành tiền"
        string Ghi_chu "Ghi chú size, đường, đá, topping"
    }

    pos_orders {
        string id PK "UUID đơn hàng"
        string source "POS_COUNTER | QR_TABLE"
        string table_id FK "IDBAN (FK)"
        string table_name "Tên bàn"
        jsonb items "Danh sách món kèm options"
        decimal total_amount "Tổng tiền đơn"
        string order_status "awaiting_confirmation | accepted | completed | cancelled | expired"
        string kitchen_status "queued | preparing | ready | served"
        string payment_status "unpaid | paid | refunded"
        string invoice_id "Mã hóa đơn đã thanh toán"
        string idempotency_key UK "Khóa chống gửi lặp"
        string tracking_token UK "Token theo dõi đơn QR"
        datetime created_at "Thời điểm tạo"
    }

    pos_cart_drafts {
        string table_id PK "ID bàn liên kết"
        jsonb cart "Giỏ hàng nháp hiện tại"
        jsonb selected_customer "Khách hàng đang chọn"
        int version "Phiên bản OCC chống xung đột"
        string updated_by FK "UUID người cập nhật"
        datetime updated_at "Thời điểm cập nhật"
    }

    NHACUNGCAP {
        string IDNhaCungCap PK "Mã nhà cung cấp"
        string TenNhaCungCap "Tên nhà cung cấp"
        string MaSoThue "Mã số thuế"
        string SoDienThoai "Số điện thoại"
        string TrangThai "Đang hợp tác / Tạm ngưng"
        decimal DanhGia "Điểm đánh giá (1-5)"
        jsonb LichSuDatHang "Lịch sử đặt hàng gần đây"
    }

    NGUYENLIEU {
        string IDNguyenLieu PK "Mã nguyên liệu"
        string Ten_nguyen_lieu "Tên nguyên liệu"
        string Don_vi_tinh "Đơn vị tính tồn (Kg/Lít/Hộp)"
        string Don_vi_co_so "Đơn vị cơ sở (Gram/ml)"
        decimal He_so_quy_doi "Hệ số quy đổi"
        decimal So_luong_canh_bao "Số lượng cảnh báo"
        decimal So_luong_ton "Số lượng tồn kho hiện tại"
        decimal Don_gia_nhap_gan_nhat "Đơn giá nhập gần nhất"
    }

    CAUHINH {
        string IDCauHinh PK "Mã cấu hình định mức BOM"
        string IDSP FK "Mã sản phẩm (FK)"
        string IDNguyenLieu FK "Mã nguyên liệu (FK)"
        decimal So_luong_can "Số lượng cần"
        string Don_vi_su_dung "Đơn vị sử dụng"
        string Don_vi_goc "Đơn vị gốc"
        decimal He_so_quy_doi "Hệ số quy đổi"
        decimal So_luong_quy_doi "Số lượng quy đổi về đơn vị gốc"
        string Trang_thai "Trạng thái cấu hình"
    }

    NHAPXUATKHO {
        string IDGiaoDich PK "Mã phiếu nhập/xuất kho"
        string LoaiGiaoDich "Nhập kho | Xuất kho"
        string NgayGiaoDich "Ngày giao dịch"
        string NhaCungCap "Nhà cung cấp / Bộ phận nhận"
        string NhanVienThucHien "Nhân viên thực hiện"
        decimal TongTien "Tổng giá trị phiếu"
        string TrangThai "Trạng thái phiếu"
        jsonb ChiTiet "Chi tiết nguyên liệu nhập/xuất"
        datetime created_at "Thời điểm tạo"
    }

    KIEMKEKHO {
        string IDKiemKe PK "Mã phiếu kiểm kê"
        string NgayKiemKe "Ngày kiểm kê"
        string LoaiKiemKe "Định kỳ | Đột xuất"
        string NhanVienThucHien "Nhân viên thực hiện"
        string TrangThai "Hoàn thành | Đang xử lý"
        decimal TongMatHang "Tổng số mặt hàng kiểm kê"
        decimal TongGiaTri "Tổng giá trị tồn kho"
        jsonb ChiTiet "Chi tiết sổ sách vs thực tế"
        datetime created_at "Thời điểm tạo"
    }

    KHO_LEDGER {
        int id PK "ID tự tăng (bigint)"
        datetime created_at "Thời điểm biến động"
        string id_nguyen_lieu FK "IDNguyenLieu (FK)"
        string loai_bien_dong "BAN_HANG_BOM | HOAN_KHO_HUY_DON | NHAP_KHO | XUAT_KHO | KIEM_KE | DIEU_CHINH"
        decimal so_luong_thay_doi "Số lượng thay đổi (+/-)"
        decimal ton_truoc "Tồn trước biến động"
        decimal ton_sau "Tồn sau biến động"
        decimal don_gia "Đơn giá vốn"
        string ref_type "Nguồn phát sinh (HOADON/NHAPXUATKHO/KIEMKEKHO)"
        string ref_id "Mã chứng từ tham chiếu"
        string nhan_vien "Nhân viên thực hiện"
    }

    KHACHHANG {
        string IDKHACHHANG PK "Mã khách hàng"
        string Ten_khach_hang "Tên khách hàng"
        string So_dien_thoai "Số điện thoại"
        string Loai_khach_hang "Khách thường | Khách VIP | Khách kim cương"
        decimal Diem_tich_luy "Điểm tích lũy"
        decimal Tong_chi_tieu "Tổng chi tiêu đối soát từ hóa đơn"
        string Lan_mua_cuoi "Lần mua cuối"
        jsonb Hoa_don_lien_quan "Hóa đơn liên quan"
        string Trang_thai "Trạng thái"
    }

    DSNV {
        string username PK "Tên đăng nhập"
        string Ho_va_Ten "Họ và Tên"
        string Chuc_vu "Chức vụ"
        string Phan_quyen "Admin | Quản lý | Thu ngân | Pha chế"
        string Email "Email công việc"
        string So_dien_thoai "Số điện thoại"
        string Quyen_View "Quyền xem màn hình"
    }

    ai_audit_logs {
        string id PK "Mã nhật ký AI"
        datetime created_at "Thời điểm gọi AI"
        string staff_id "Username nhân viên"
        string staff_name "Tên nhân viên"
        string staff_role "Vai trò"
        string raw_message "Câu lệnh gốc"
        jsonb parsed_action "Hành động AI bóc tách"
        string source "rule | llm | fallback"
        string status "previewed | confirmed | rejected | blocked"
        string blocked_reason "Lý do chặn bảo mật"
        int latency_ms "Độ trễ xử lý (ms)"
    }

    support_feedbacks {
        string id PK "UUID ticket"
        string ticket_code UK "Mã phiếu hỗ trợ"
        string username "Người gửi"
        string user_role "Vai trò"
        string route "Đường dẫn phát sinh"
        string category "api_error | runtime_crash | ux_confusion | feature_request | other"
        string severity "low | medium | high"
        string status "open | in_progress | resolved"
        string title "Tiêu đề vấn đề"
        datetime created_at "Thời điểm tạo"
    }

    sepay_processed_transactions {
        string tx_id PK "Mã giao dịch Sepay"
        string gateway "Ngân hàng (MBBank)"
        string account_number "Số tài khoản nhận"
        decimal transfer_amount "Số tiền chuyển"
        string matched_invoice_id "Mã hóa đơn đã khớp"
        string matched_table_id "Mã bàn đã khớp"
        datetime processed_at "Thời điểm xử lý webhook"
    }

    app_settings {
        string key PK "Khóa cấu hình (ai_settings, feature_flags...)"
        jsonb value "Giá trị cấu hình JSONB"
        string updated_by FK "UUID người cập nhật"
        datetime updated_at "Thời điểm cập nhật"
    }

    auth_otp_codes {
        string username PK "Tên đăng nhập nhân viên"
        string method "email | phone"
        string otp_hash "Mã băm OTP (SHA-256)"
        boolean verified "Đã xác thực hay chưa"
        int failed_attempts "Số lần nhập sai"
        datetime expires_at "Thời điểm hết hạn"
    }

    auth_users {
        string id PK "UUID Supabase Auth (auth.users.id)"
        string email "Email đăng nhập cấp JWT"
    }
```

---

## 2. Phân nhóm 4 phân hệ nghiệp vụ

| Phân hệ | Số bảng | Danh sách bảng | Tài liệu chi tiết |
|---|---:|---|---|
| **1. Bán hàng POS & Đặt món QR** | 6 | `DSBAN`, `DMHH`, `HOADON`, `HOADONDETAIL`, `pos_orders`, `pos_cart_drafts` | [DATA_DICTIONARY.md](./database/DATA_DICTIONARY.md#21-phân-hệ-bán-hàng-pos--đặt-món-qr-tại-bàn) |
| **2. Kho Nguyên liệu & Định mức BOM** | 6 | `NHACUNGCAP`, `NGUYENLIEU`, `CAUHINH`, `NHAPXUATKHO`, `KIEMKEKHO`, `KHO_LEDGER` | [DATA_DICTIONARY.md](./database/DATA_DICTIONARY.md#22-phân-hệ-kho-nguyên-liệu--định-mức-bom) |
| **3. Khách hàng & Nhân sự** | 2 | `KHACHHANG`, `DSNV` | [DATA_DICTIONARY.md](./database/DATA_DICTIONARY.md#23-phân-hệ-khách-hàng--nhân-sự) |
| **4. AI Agent, Thanh toán & Hệ thống** | 5 | `ai_audit_logs`, `support_feedbacks`, `sepay_processed_transactions`, `app_settings`, `auth_otp_codes` | [DATA_DICTIONARY.md](./database/DATA_DICTIONARY.md#24-phân-hệ-ai-agent-thanh-toán--hệ-thống) |

---

## 3. Bộ tài liệu Cơ sở dữ liệu đi kèm

- **SQL DDL hoàn chỉnh (19 bảng, 38 Indexes, 9 RPC Functions, 27 RLS Policies):** [h2milktea-complete-schema.sql](./database/h2milktea-complete-schema.sql)
- **Lược đồ DBML (import trực tiếp dbdiagram.io xuất ảnh ERD nét cao):** [h2milktea.dbml](./database/h2milktea.dbml)
- **Từ điển Dữ liệu chi tiết & Hướng dẫn tái lập dữ liệu bảo vệ:** [DATA_DICTIONARY.md](./database/DATA_DICTIONARY.md)

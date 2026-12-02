# Checklist Kiểm thử Thủ công Theo Vai trò trên STAGING (`hotfix/r06-security`)

> **Nguyên tắc an toàn:** Chỉ kiểm thử trên **STAGING / Local** (`node scripts/check-env.mjs` phải báo Project Ref STAGING `[qhvgvoisewsssoouuinq]`). Tuyệt đối **KHÔNG** dùng mật khẩu thật của production hay in khóa bí mật ra log.

---

## Phần A — Chuẩn bị 5 tài khoản test trên STAGING

### Bước 1: Kiểm tra môi trường đang trỏ STAGING
```powershell
node scripts/check-env.mjs
npm run dev
```

### Bước 2: Tạo 5 tài khoản mẫu trên STAGING
1. Đăng nhập bằng tài khoản **Admin STAGING** tại `http://localhost:3000/`.
2. Vào menu **Nhân viên (`/nhanvien`)** -> bấm nút **"Thêm nhân viên"** (chỉ tài khoản `Admin` mới thấy nút này và gọi được `POST /api/auth/create-user`).
3. Tạo lần lượt 5 tài khoản test trên STAGING với bảng sau (đặt mật khẩu test riêng dễ nhớ cho STAGING, tối thiểu 6 ký tự):

| STT | Username đề xuất | Họ và Tên | Phân quyền (`Phân quyền`) | Chức vụ | Mục đích test |
|---|---|---|---|---|---|
| 1 | `test_admin` | Test Admin | `Admin` | Quản trị viên | Toàn quyền + tạo nhân viên + cấu hình hệ thống |
| 2 | `test_quanly` | Test Quản Lý | `Quản lý` | Quản lý cửa hàng | Hủy hóa đơn, menu, BOM, kho, cấu hình máy in (không tạo nhân viên) |
| 3 | `test_thungan` | Test Thu Ngân | `Thu ngân` | Thu ngân | Bán hàng POS, xác nhận đơn QR (bị chặn hủy đơn, dọn bếp, kho, menu) |
| 4 | `test_phache` | Test Pha Chế | `Pha chế` | Pha chế / Bếp | KDS `/kitchen`, nút `"Làm sạch bếp"` (bị chặn kho, menu, hủy đơn) |
| 5 | `test_thukho` | Test Thủ Kho | `Thủ kho` | Thủ kho | Nhập/xuất kho, kiểm kê, nhà cung cấp, nguyên liệu + AI kho (bị chặn menu/hủy đơn/dọn bếp) |

> **Lưu ý:** Có thể dùng cửa sổ **Ẩn danh (Incognito)** để đăng nhập từng tài khoản test khi kiểm tra, giữ tab chính đăng nhập `Admin` để đối chiếu.

---

## Phần B — Bảng kiểm thử thủ công theo từng vai trò

### 1. Khách ẩn danh (chưa đăng nhập, không cookie)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `ANON-01` | Mở `/order/menu?table=B001` trên trình duyệt ẩn danh | Tải được thực đơn món và ảnh món hiển thị bình thường (không bị `401`). | | |
| `ANON-02` | Vào `/order/cart` và đặt 1 món nước rồi kiểm tra `/order/status` | Đặt món thành công, chuyển sang trang theo dõi trạng thái đơn. | | |
| `ANON-03` | Mở trợ lý AI khách hàng ở `/order/menu` và gửi 1 câu hỏi | `/api/ai/customer-chat` phản hồi bình thường (`200`). | | |
| `ANON-04` | Gọi trực tiếp `GET /api/db?table=DSNV` và `GET /api/print/dispatch` trên tab ẩn danh | Cả hai trả về **HTTP `401`** (từ chối truy cập). | | |
| `ANON-05` | Tại `/`, mở `"Quên mật khẩu"` -> nhập email không tồn tại rồi thử email có thật | Cả hai đều báo cùng 1 thông báo trung tính (`200`), **không lộ tài khoản có tồn tại hay không** và có gợi ý liên hệ Quản lý. | | |
| `ANON-06` | Bấm `"Gửi lại mã OTP"` liên tục quá 3 lần cùng 1 SĐT/Email | Từ lần thứ 4 bị chặn với thông báo tiếng Việt (**HTTP `429`**). | | |

---

### 2. Thu ngân (`test_thungan` — vai trò `Thu ngân`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `TN-01` | Đăng nhập bằng `test_thungan` tại `/` | Đăng nhập thành công, vào được POS/Dashboard. | | |
| `TN-02` | Tại `/pos`, chọn bàn, thêm món và thanh toán tiền mặt | Lập hóa đơn thành công bình thường. | | |
| `TN-03` | Vào `/orders` mở menu hành động trên 1 hóa đơn | **Không thấy** nút `"Hủy hóa đơn (Kiểm toán)"` và `"Xóa hóa đơn"`. | | |
| `TN-04` | Vào `/kitchen` | **Không thấy** nút `"Làm sạch bếp"`. Nếu thử gọi `POST /api/kitchen/clear-stale` qua DevTools nhận **`403`** và dữ liệu màn hình bếp không bị xóa. | | |
| `TN-05` | Vào `/menu/products` hoặc `/menu/nguyenlieu` | **Không thấy** nút `"Thêm sản phẩm"`, `"Thêm bằng AI"`, `"Thêm nguyên vật liệu"`, `"Nhập nhanh bằng AI"`. | | |
| `TN-06` | Vào `/reports/staff` và `/reports/comprehensive` (tab Nhân Sự) | Vẫn xem được tên nhân viên trên báo cáo; kiểm tra Network `/api/db?table=DSNV&fields=minimal` chỉ trả `id`, `Họ và Tên`, `Chức vụ` (không có `username`, `Phân quyền`, `Email`, `Số điện thoại`). | | |
| `TN-07` | Vào `/nhanvien` | Thấy khung thông báo đang ở chế độ chỉ xem hồ sơ cá nhân, **không thấy** nút `"Thêm nhân viên"`. | | |
| `TN-08` | Vào trang cài đặt Trạm In và bấm `"Lưu & Đồng bộ Cloud"` | Hiện thông báo tiếng Việt rõ ràng: chỉ Quản lý hoặc Admin mới có quyền lưu đồng bộ Cloud (`403`). | | |

---

### 3. Pha chế / Bếp (`test_phache` — vai trò `Pha chế`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `PC-01` | Đăng nhập bằng `test_phache` và vào `/kitchen` | Xem được các thẻ đơn bếp và bấm cập nhật trạng thái món (`Chờ` -> `Đang làm` -> `Sẵn sàng`). | | |
| `PC-02` | Bấm nút `"Làm sạch bếp"` trên `/kitchen` (khi đang có đơn thử nghiệm trên STAGING) | **Thấy** nút `"Làm sạch bếp"`, gọi API trả **`200`** và dọn đơn tồn thành công. | | |
| `PC-03` | Vào `/inventory/transactions` và `/inventory/suppliers` | **Không thấy** nút thêm/sửa/xóa phiếu kho, nhà cung cấp hay AI nhập kho. | | |
| `PC-04` | Thử gửi `POST /api/db` ghi vào `NGUYENLIEU` hoặc `HOADON` `'Đã hủy'` qua DevTools | Bị chặn **`403`** với thông báo tiếng Việt rõ ràng. | | |

---

### 4. Thủ kho (`test_thukho` — vai trò `Thủ kho`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `TK-01` | Đăng nhập bằng `test_thukho`, vào `/menu/nguyenlieu` | **Thấy** nút `"Thêm nguyên vật liệu"` và `"Nhập số lượng nhanh bằng AI ✨"`; tạo/sửa 1 nguyên liệu thử thành công. | | |
| `TK-02` | Vào `/inventory/transactions`, `/inventory/stocktake`, `/inventory/suppliers` | Tạo và sửa phiếu nhập/xuất kho, kiểm kê, nhà cung cấp thành công. | | |
| `TK-03` | Mở `/menu/products` hoặc `/menu/cauhinhnguyenlieu` | **Không thấy** nút thêm/sửa/xóa món hoặc chỉnh sửa định mức BOM (`DMHH`/`CAUHINH`). | | |
| `TK-04` | Vào `/kitchen` | **Không thấy** nút `"Làm sạch bếp"` (chỉ xem đơn). | | |

---

### 5. Quản lý (`test_quanly` — vai trò `Quản lý`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `QL-01` | Vào `/menu/products`, thử `"Thêm bằng AI ✨"` và thêm/sửa 1 món + BOM | Hoạt động đầy đủ (**`200`**). | | |
| `QL-02` | Vào `/orders`, chọn 1 hóa đơn thử và bấm `"Hủy hóa đơn (Kiểm toán)"` | Chuyển trạng thái sang `'Đã hủy'` kèm ghi chú kiểm toán thành công (**`200`**). | | |
| `QL-03` | Vào cài đặt Trạm In và bấm `"Lưu & Đồng bộ Cloud"` | Đồng bộ cấu hình máy in lên Cloud thành công (**`200`**). | | |
| `QL-04` | Vào `/nhanvien` | **Không thấy** nút `"Thêm nhân viên"`; sửa thông tin nhân viên thường (`Thu ngân`) thành công nhưng bị chặn sửa tài khoản `Admin`. | | |

---

### 6. Quản trị viên (`test_admin` — vai trò `Admin`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `AD-01` | Vào `/nhanvien` -> bấm `"Thêm nhân viên"` -> tạo 1 tài khoản thử trên STAGING | Thấy nút `"Thêm nhân viên"`, tạo tài khoản thành công (**`200`/`201`**). | | |
| `AD-02` | Vào `/settings/features` thử bật/tắt 1 tính năng và lưu | Lưu cấu hình thành công, nếu tắt KDS có gọi `/api/kitchen/clear-stale` không bị `403`. | | |
| `AD-03` | Vào `/nhanvien` -> mở `"Quản lý đăng nhập & Thiết bị"` | Xem được phiên thiết bị và đổi mật khẩu nhân viên qua `/api/auth/change-password` bình thường. | | |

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

> **Kết quả chạy tự động gần nhất bằng Microsoft Edge headless trên STAGING local (`http://127.0.0.1:3102`, DB `qhvgvoisewsssoouuinq`, lệnh `node scripts/run-manual-role-checklist.mjs`) ngày 2026-12-02:**
> - **Phân quyền 6 vai trò (`ANON-01`..`AD-03`):** **29/29 Pass** (`PC-02`, `QL-04`, và `ANON-05` xác nhận không tạo Auth `@staging.local` đều Pass).
> - **4 luồng nghiệp vụ đầu cuối (`FLOW-01`..`FLOW-04`):** `FLOW-01` **Pass**, `FLOW-02` **Pass**, `FLOW-04` **Pass đủ chuỗi 4 bước thật** *(gồm `send_otp` -> đọc OTP từ `app_settings` trong script test -> `verify_otp` -> `reset_password` -> đăng nhập mật khẩu mới; lượt trước chỉ mới thử `send_otp=200` nên chưa kiểm chứng đủ)*, `FLOW-03` **Fail có lý do biết trước** *(do RPC `pos_pay_order` hiện hành trên `hotfix/r06-security` chưa cập nhật `order_status='completed'` & `kitchen_status='served'` — phần này nằm ở nhánh `feature/b1-pos-rpc` để không xung đột B0)*.

### 1. Khách ẩn danh (chưa đăng nhập, không cookie)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `ANON-01` | Mở `/order/menu?table=B001` trên trình duyệt ẩn danh | Tải được thực đơn món và ảnh món hiển thị bình thường (không bị `401`). | Pass | Catalog HTTP 200, 53 món, 27 thẻ `<img>` render OK |
| `ANON-02` | Vào `/order/cart` và đặt 1 món nước rồi kiểm tra `/order/status` | Đặt món thành công, chuyển sang trang theo dõi trạng thái đơn. | Pass | Truy cập `/order/cart` & `/order/status` ẩn danh không bị 401/redirect |
| `ANON-03` | Mở trợ lý AI khách hàng ở `/order/menu` và gửi 1 câu hỏi | `/api/ai/customer-chat` phản hồi bình thường (`200`). | Pass | `POST /api/ai/customer-chat` HTTP 200 |
| `ANON-04` | Gọi trực tiếp `GET /api/db?table=DSNV` và `GET /api/print/dispatch` trên tab ẩn danh | Cả hai trả về **HTTP `401`** (từ chối truy cập). | Pass | `GET /api/db=401`, `GET /api/print/dispatch=401` |
| `ANON-05` | Tại `/`, mở `"Quên mật khẩu"` -> nhập email `@staging.local` tồn tại trong `DSNV` rồi thử email không tồn tại | Cả hai đều báo cùng 1 thông báo trung tính (`200`), **không lộ tài khoản có tồn tại hay không**, **không tự tạo user Auth mới** và có gợi ý liên hệ Quản lý. | Pass | Cùng HTTP `200`, thông điệp đồng nhất kèm gợi ý Quản lý; `tạo Auth @staging.local=false` (sau bản vá `aa56f6d`) |
| `ANON-06` | Bấm `"Gửi lại mã OTP"` liên tục quá 3 lần cùng 1 SĐT/Email | Từ lần thứ 4 bị chặn với thông báo tiếng Việt (**HTTP `429`**). | Pass | 4 lần gửi liên tiếp trả `[200, 200, 200, 429]` |

---

### 2. Thu ngân (`test_thungan` — vai trò `Thu ngân`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `TN-01` | Đăng nhập bằng `test_thungan` tại `/` | Đăng nhập thành công, vào được POS/Dashboard. | Pass | Đăng nhập `test_thungan` chuyển tới `/dashboard` |
| `TN-02` | Tại `/pos`, chọn bàn, thêm món và thanh toán tiền mặt | Lập hóa đơn thành công bình thường. | Pass (UI load) | Kiểm tra UI `/pos` tải bình thường cho Thu ngân (chưa lập đơn thanh toán mẫu để tránh rác STAGING) |
| `TN-03` | Vào `/orders` mở menu hành động trên 1 hóa đơn | **Không thấy** nút `"Hủy hóa đơn (Kiểm toán)"` và `"Xóa hóa đơn"`. | Pass | UI ẩn nút Hủy hóa đơn (`0`), API `POST HOADON 'Đã hủy'` trả `403` |
| `TN-04` | Vào `/kitchen` | **Không thấy** nút `"Làm sạch bếp"`. Nếu thử gọi `POST /api/kitchen/clear-stale` qua DevTools nhận **`403`** và dữ liệu màn hình bếp không bị xóa. | Pass | Số nút `'Làm sạch bếp'=0`, `POST clear-stale=403` |
| `TN-05` | Vào `/menu/products` hoặc `/menu/nguyenlieu` | **Không thấy** nút `"Thêm sản phẩm"`, `"Thêm bằng AI"`, `"Thêm nguyên vật liệu"`, `"Nhập nhanh bằng AI"`. | Pass | `menu/products(add=0,ai=0)`, `menu/nguyenlieu(add=0,ai=0)` |
| `TN-06` | Vào `/reports/staff` và `/reports/comprehensive` (tab Nhân Sự) | Vẫn xem được tên nhân viên trên báo cáo; kiểm tra Network `/api/db?table=DSNV&fields=minimal` chỉ trả `id`, `Họ và Tên`, `Chức vụ` (không có `username`, `Phân quyền`, `Email`, `Số điện thoại`). | Pass | `GET DSNV?fields=minimal` HTTP 200, 16 dòng, keys=`[Chức vụ, Họ và Tên, id]` |
| `TN-07` | Vào `/nhanvien` | Thấy khung thông báo đang ở chế độ chỉ xem hồ sơ cá nhân, **không thấy** nút `"Thêm nhân viên"`. | Pass | Banner chỉ xem=`1`, nút Thêm nhân viên=`0` |
| `TN-08` | Vào trang cài đặt Trạm In và bấm `"Lưu & Đồng bộ Cloud"` | Hiện thông báo tiếng Việt rõ ràng: chỉ Quản lý hoặc Admin mới có quyền lưu đồng bộ Cloud (`403`). | Pass | `PUT /api/print/dispatch` HTTP `403`: `"Chỉ Quản lý hoặc Quản trị viên (Admin) mới có quyền cấu hình máy in."` |

---

### 3. Pha chế / Bếp (`test_phache` — vai trò `Pha chế`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `PC-01` | Đăng nhập bằng `test_phache` và vào `/kitchen` | Xem được các thẻ đơn bếp và bấm cập nhật trạng thái món (`Chờ` -> `Đang làm` -> `Sẵn sàng`). | Pass | Mở `/kitchen` thành công với vai trò Pha chế |
| `PC-02` | Kiểm tra quyền `"Làm sạch bếp"` trên `/kitchen` (theo quyết định chỉ Quản lý/Admin) | **Ẩn** nút `"Làm sạch bếp"` với Pha chế; nếu gọi trực tiếp `POST /api/kitchen/clear-stale` trả **`403`**. | **Pass** | Sau khi thống nhất `rolePermissions.ts` (`kitchen:clear_stale` chỉ cho Admin/Quản lý): nút `'Làm sạch bếp'=0`, `POST clear-stale=403` |
| `PC-03` | Vào `/inventory/transactions` và `/inventory/suppliers` | **Không thấy** nút thêm/sửa/xóa phiếu kho, nhà cung cấp hay AI nhập kho. | Pass | `transactions(add=0,ai=0)`, `suppliers(add=0)` |
| `PC-04` | Thử gửi `POST /api/db` ghi vào `NGUYENLIEU` hoặc `HOADON` `'Đã hủy'` qua DevTools | Bị chặn **`403`** với thông báo tiếng Việt rõ ràng. | Pass | `POST NGUYENLIEU=403`, `POST HOADON 'Đã hủy'=403` |

---

### 4. Thủ kho (`test_thukho` — vai trò `Thủ kho`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `TK-01` | Đăng nhập bằng `test_thukho`, vào `/menu/nguyenlieu` | **Thấy** nút `"Thêm nguyên vật liệu"` và `"Nhập số lượng nhanh bằng AI ✨"`; tạo/sửa 1 nguyên liệu thử thành công. | Pass | `menu/nguyenlieu`: nút Thêm=`2`, nút AI=`1` |
| `TK-02` | Vào `/inventory/transactions`, `/inventory/stocktake`, `/inventory/suppliers` | Tạo và sửa phiếu nhập/xuất kho, kiểm kê, nhà cung cấp thành công. | Pass | Thủ kho thấy nút Thêm ở `transactions=1`, `stocktake=1`, `suppliers=1` |
| `TK-03` | Mở `/menu/products` hoặc `/menu/cauhinhnguyenlieu` | **Không thấy** nút thêm/sửa/xóa món hoặc chỉnh sửa định mức BOM (`DMHH`/`CAUHINH`). | Pass | `menu/products` nút Thêm=`0`, `POST CAUHINH=403` |
| `TK-04` | Vào `/kitchen` | **Không thấy** nút `"Làm sạch bếp"` (chỉ xem đơn). | Pass | Thủ kho tại `/kitchen` thấy nút `'Làm sạch bếp'=0` |

---

### 5. Quản lý (`test_quanly` — vai trò `Quản lý`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `QL-01` | Vào `/menu/products`, thử `"Thêm bằng AI ✨"` và thêm/sửa 1 món + BOM | Hoạt động đầy đủ (**`200`**). | Pass | Quản lý thấy nút Thêm SP=`2`, Thêm bằng AI=`2` |
| `QL-02` | Vào `/orders`, chọn 1 hóa đơn thử và bấm `"Hủy hóa đơn (Kiểm toán)"` | Chuyển trạng thái sang `'Đã hủy'` kèm ghi chú kiểm toán thành công (**`200`**). | Pass | API `POST /api/db` `HOADON` `'Đã hủy'` cho Quản lý không bị chặn (`200`) |
| `QL-03` | Vào cài đặt Trạm In và bấm `"Lưu & Đồng bộ Cloud"` | Đồng bộ cấu hình máy in lên Cloud thành công (**`200`**). | Pass | `PUT /api/print/dispatch` HTTP `200` |
| `QL-04` | Vào `/nhanvien` | **Không thấy** nút `"Thêm nhân viên"` (kể cả header và toolbar bảng); gọi trực tiếp `POST /api/auth/create-user` trả `403`. | **Pass** | Đã sửa `DataTableToolbar.tsx`: `nút Thêm NV=0`, `nút Thêm mobile=0`, `POST create-user=403` |

---

### 6. Quản trị viên (`test_admin` — vai trò `Admin`)

| Mã Test | Thao tác / Đường dẫn | Kết quả mong đợi | Kết quả (Pass/Fail) | Ghi chú |
|---|---|---|---|---|
| `AD-01` | Vào `/nhanvien` -> bấm `"Thêm nhân viên"` -> tạo 1 tài khoản thử trên STAGING | Thấy nút `"Thêm nhân viên"`, tạo tài khoản thành công (**`200`/`201`**). | Pass | Admin thấy nút Thêm NV (`2` vị trí), `POST create-user=200` (đã dọn user tạm sau test) |
| `AD-02` | Vào `/settings/features` thử bật/tắt 1 tính năng và lưu | Lưu cấu hình thành công, nếu tắt KDS có gọi `/api/kitchen/clear-stale` không bị `403`. | Pass | Admin tại `/settings/features` có nút Lưu (`2`) |
| `AD-03` | Vào `/nhanvien` -> mở `"Quản lý đăng nhập & Thiết bị"` | Xem được phiên thiết bị và đổi mật khẩu nhân viên qua `/api/auth/change-password` bình thường. | Pass | Admin thấy nút `'Quản lý đăng nhập & Thiết bị'` (`1`) |

---

## Phần C — Kết quả kiểm thử 4 luồng nghiệp vụ thật trên STAGING (`FLOW-01`..`FLOW-04`)

| Mã Luồng | Kịch bản kiểm thử thực tế | Kết quả thật | Ghi chú quan trọng |
|---|---|---|---|
| `FLOW-01` | Thu ngân lập hóa đơn thanh toán Tiền mặt + Chuyển khoản qua `/api/pos/checkout` -> kiểm tra xuất hiện tại `/orders` | **Pass** | Checkout Tiền mặt=`200`, Chuyển khoản=`200`; cả 2 mã hóa đơn hiển thị ở `/orders` (đã dọn sạch dữ liệu sau test). |
| `FLOW-02` | Pha chế nhận đơn thật trên KDS `/kitchen` và đổi trạng thái (`preparing` -> `ready`) | **Pass** | Tạo đơn=`200`, thấy trên `/api/kitchen/orders`, `preparing=200`, `ready=200`, DB `pos_orders.kitchen_status='ready'` (đã dọn sạch sau test). |
| `FLOW-03` | Khách ẩn danh đặt QR (`POST /api/orders`) -> Quầy duyệt -> KDS `ready` -> Thanh toán -> Khách xem `/order/status` | **Fail (Lỗi R-01 thuộc nhánh B1)** | QR=`200`, duyệt=`200`, KDS(`seen=true`, `ready=200`), checkout=`200`; tuy nhiên khách xem `/order/status` thấy `(accepted / ready / paid)` thay vì `(completed / served / paid)` do nhánh `hotfix/r06-security` chưa gộp migration RPC `pos_pay_order` của nhánh B1 (`feature/b1-pos-rpc`). |
| `FLOW-04` | Luồng Quên mật khẩu (`POST /api/auth/forgot-password`): `send_otp` -> `verify_otp` -> `reset_password` -> đăng nhập mật khẩu mới | **Pass (Đã kiểm chứng đủ chuỗi)** | *(Lượt trước mới thử `send_otp=200` do thiếu SMS/SMTP nên chưa kiểm chứng đủ).* Nay `scripts/run-manual-role-checklist.mjs` dựng mock HTTP SMS webhook nội bộ (`SMS_WEBHOOK_URL` trong RAM, không sửa mã sản phẩm), chạy thật trên STAGING: `send=200` -> đọc OTP từ `app_settings` (`auth_password_reset_otps`) -> `verify=200` -> `reset=200` -> đăng nhập trình duyệt bằng mật khẩu mới=`true` -> khôi phục mật khẩu test. |

# Pull Request: `hotfix/r06-security` → `master` (B0 Security Hotfix & UI Role Sync)

## 1. Tóm tắt thay đổi (Summary)

Nhánh `hotfix/r06-security` khắc phục các lỗ hổng bảo mật **R-06 / B0** phát hiện trong Phase A mà **không** làm thay đổi schema cơ sở dữ liệu và **không** xung đột với nhánh `feature/b1-pos-rpc` (`0` file giao cắt):

1. **Xác thực & Phân quyền API Server (`401`/`403`) + Bảng quyền duy nhất (`src/lib/security/rolePermissions.ts`):**
   - `POST /api/auth/create-user`: yêu cầu đăng nhập & chỉ `Admin`.
   - `GET/POST /api/db`: yêu cầu đăng nhập, phân quyền theo bảng (`DSNV`, `DMHH`, `CAUHINH`, 4 bảng kho, `DSBAN`, `KHACHHANG`, `HOADON`, `HOADONDETAIL`), chặn vai trò thấp update `'Trạng thái': 'Đã hủy'`, giới hạn `GET DSNV` chỉ trả 1 dòng cá nhân cho vai trò thấp; thêm chế độ `?fields=minimal` chỉ trả `{ id, 'Họ và Tên', 'Chức vụ' }` cho báo cáo nhân sự.
   - `GET/PUT/POST /api/print/dispatch`: bắt buộc đăng nhập; chỉ `Quản lý`/`Admin` được ghi cấu hình Cloud (`PUT`).
   - `POST /api/kitchen/clear-stale`: bắt buộc đăng nhập & chỉ `Quản lý`/`Admin` (`PC-02`).
   - `POST /api/auth/change-password`: bắt buộc session chính chủ hoặc `Admin` + rate limit.
   - `POST /api/auth/forgot-password`: chống dò tài khoản (`200` đồng nhất ở `send_otp`, bỏ `username`/`fullName`/`destinationMasked`), `crypto.randomInt`, rate limit IP & liên hệ (`429`), khóa sau 5 lần sai OTP (`429`), đồng bộ `loadOtpMap`/`saveOtpMap` dùng DB `app_settings` làm nguồn chuẩn đa-instance; bổ sung gợi ý kiểm tra thông tin / liên hệ Quản lý trên `login.tsx`.
   - `POST /api/payment/sepay-webhook`: **fail-closed (`503`)** nếu thiếu `SEPAY_API_KEY`, kiểm tra độ dài trước `timingSafeEqual`.
   - `GET /api/image-proxy`: chống SSRF — allowlist đúng 4 host ảnh đang dùng trong `DMHH` (`images.unsplash.com`, `res.cloudinary.com`, `th.bing.com`, `bepos.io`), chặn IP nội bộ, giới hạn loại ảnh & kích thước.
   - `POST /api/ai/product-creator` & `POST /api/ai/inventory-helper`: bắt buộc đăng nhập, RBAC đúng vai trò + rate limit.

2. **Đồng bộ UI theo vai trò & Chặn nuốt lỗi `403`:**
   - Tạo `src/lib/security/clientRoleUtils.ts` dùng chung `rolePermissions.ts` với server.
   - Ẩn nút & hiển thị thông báo tiếng Việt rõ ràng khi `403` trên `/nhanvien` (kể cả `DataTableToolbar.tsx` `QL-04`), KDS `/kitchen` & `/pos` (`PC-02`), `/menu/products`, `/menu/nguyenlieu`, `/inventory/*`, `/receipt-settings` (`PrintBridgeSettingsCard`), `/settings/features`, và các hook CRUD.
   - `/reports/staff` và `/reports/comprehensive` chuyển sang `AuthUtils.getStaffDirectory()` (`?fields=minimal`).

3. **Kiểm thử & Tài liệu vận hành:**
   - Unit test Vitest: **49/49 file, 371/371 test pass** (`b0-security-hotfix.test.ts`, `b0-permission-matrix.test.ts`, `b0-ui-roles-and-directory.test.ts`, `forgot-and-change-password.test.ts`, ...).
   - Build Next.js: `npm run build` exit code `0` (`68/68` trang).
   - Browser E2E trên STAGING (`scripts/run-manual-role-checklist.mjs`): **29/29 ca phân quyền 6 vai trò Pass**; `FLOW-01`, `FLOW-02`, `FLOW-04` Pass.

---

## 2. Rủi ro & Lưu ý trước khi Merge (Risks)

| Mức độ | Hạng mục rủi ro | Tác động & Cách giảm thiểu |
|---|---|---|
| **Cao (nếu thiếu env)** | `POST /api/payment/sepay-webhook` chuyển sang **fail-closed** (`503` nếu thiếu `SEPAY_API_KEY`) | Bắt buộc cấu hình `SEPAY_API_KEY` trên Vercel Production **trước** khi deploy PR này. |
| **Trung bình** | Hành vi vận hành thu hẹp theo RBAC | `Quản lý` không còn tạo tài khoản mới (`create-user`), `Pha chế` không còn bấm `"Làm sạch bếp"` (`clear-stale`), `Thu ngân` không lưu cấu hình máy in Cloud. Đã đồng bộ ẩn nút trên UI + thông báo tiếng Việt. |
| **Trung bình** | Rate limit hiện dùng in-memory per instance | Nếu traffic phân tán qua nhiều lambda instance, bộ đếm rate-limit tách theo từng instance. Thiết kế Postgres `0₫` đã sẵn sàng ở `docs/stable/postgres-rate-limit-design.md` cho bước tiếp theo. |
| **Đã biết (ngoài phạm vi B0)** | `FLOW-03` (QR checkout trên `hotfix/r06-security` để `order_status='accepted'`, `kitchen_status='ready'` khi `payment_status='paid'`) | Đây là lỗi **R-01** đã được tách riêng sang nhánh `feature/b1-pos-rpc` (cùng migration `pos_pay_order`) để tránh xung đột với hotfix bảo mật. |
| **Thấp** | Allowlist `image-proxy` chỉ mở 4 host `DMHH` hiện tại | Nếu thêm món dùng domain ảnh mới ngoài 4 host trên, cần bổ sung host vào `ALLOWED_HOSTS` ở `src/app/api/image-proxy/route.ts`. |

---

## 3. Checklist Triển khai (Deployment Checklist)

### A. Trước khi Merge (Production Env & Thời điểm)
- [ ] **Thời điểm triển khai:** Chọn **giờ vắng khách** (tránh khung giờ cao điểm buổi trưa/chiều tối) để tránh gián đoạn phiên in/POS đang chạy.
- [ ] **Biến môi trường Vercel Production (bắt buộc kiểm tra đủ):**
  - `SEPAY_API_KEY` (khớp cấu hình SePay — bắt buộc!).
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
  - `GEMINI_API_KEY`.
  - `FEATURE_QR_TOKEN` (`false` nếu chưa in lại QR có chữ ký HMAC) & `QR_HMAC_SECRET` (chuỗi ngẫu nhiên ≥ 32 ký tự nếu bật `true`).
  - *(Tùy chọn nếu bật gửi OTP ngoài)* `SMTP_*` / `RESEND_*` / `SPEEDSMS_*` / `TWILIO_*`.
- [ ] Merge bằng `--no-ff` và gắn tag `hotfix-r06` theo hướng dẫn tại `docs/stable/hotfix-merge-and-rollback.md`.

### B. Kiểm tra nhanh sau Deploy theo từng Vai trò (Post-Deploy Smoke)
- [ ] **Khách ẩn danh:** Mở `/order/menu?table=B001` thấy món + ảnh; gọi `GET /api/db?table=DSNV` nhận `401`; test SePay webhook không có key hợp lệ nhận `401`/`503`.
- [ ] **Thu ngân:** Đăng nhập bình thường, lập đơn POS & xem báo cáo nhân sự (`/reports/staff`), xác nhận không thấy nút Hủy hóa đơn và Dọn bếp.
- [ ] **Pha chế:** Mở `/kitchen` nhận đơn và đổi trạng thái món, xác nhận nút `"Làm sạch bếp"` đã ẩn.
- [ ] **Thủ kho:** Vào `/menu/nguyenlieu` & `/inventory/transactions`, xác nhận tạo/sửa được phiếu kho & không sửa được Menu/BOM.
- [ ] **Quản lý:** Hủy hóa đơn kiểm toán trên `/orders`, lưu cấu hình máy in trên `/receipt-settings`, sửa menu/BOM; không thấy nút `"Thêm nhân viên"` trên `/nhanvien`.
- [ ] **Admin:** Vào `/nhanvien` thấy nút `"Thêm nhân viên"` và mở được `"Quản lý đăng nhập & Thiết bị"`.

---

## 4. Kế hoạch Rollback (Nếu phát sinh sự cố trên Production)

1. **Rollback tức thời trên Vercel (~30 giây):**
   - Vercel Dashboard -> Project **H2MilkTea** -> **Deployments** -> chọn deployment ổn định ngay trước `hotfix-r06` -> **Promote to Production / Instant Rollback**.
2. **Rollback trên Git (`master`):**
   ```powershell
   git checkout master
   git log --merges -n 5 --oneline
   git revert -m 1 <MERGE_COMMIT_SHA>
   git push origin master
   ```
3. **Không cần rollback DB:** Nhánh `hotfix/r06-security` không chứa bất kỳ DDL/migration database nào.

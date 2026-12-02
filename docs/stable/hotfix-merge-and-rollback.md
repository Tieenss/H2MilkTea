# Kế hoạch Merge, Tag, Kiểm tra sau Deploy & Rollback cho `hotfix/r06-security`

> **Phạm vi:** Nhánh `hotfix/r06-security` (vá bảo mật B0 / R-06 + phân quyền UI theo vai trò + vá `forgot-password`).  
> **Lưu ý DB:** B0 **không** thay đổi schema/migration database; toàn bộ thay đổi nằm ở tầng ứng dụng (API route, helper bảo mật, UI theo vai trò). Rollback chỉ cần `git revert -m 1` + redeploy Vercel.

---

## 1. Tiền kiểm trước khi Merge (chỉ sau khi người dùng xác nhận OK)

```powershell
# 1. Xác nhận đang ở nhánh hotfix/r06-security và working tree sạch
git checkout hotfix/r06-security
git status

# 2. Xác nhận môi trường local chỉ trỏ STAGING (tuyệt đối không chạm production)
node scripts/check-env.mjs

# 3. Chạy toàn bộ unit test và build kiểm tra
npx vitest run
npm run build
```

Kiểm tra biến môi trường bắt buộc trên **Vercel Production** (Project Settings -> Environment Variables):
- `SEPAY_API_KEY`: bắt buộc cho webhook SePay (`/api/sepay-webhook`, fail-closed `503` nếu thiếu).
- `FEATURE_QR_TOKEN` (`true`/`false`) & `QR_HMAC_SECRET`: bắt buộc cấu hình rõ nếu bật ký token QR bàn.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Nếu bật gửi OTP qua Email/SMS: cấu hình `SMTP_EMAIL` + `SMTP_APP_PASSWORD` (hoặc `RESEND_API_KEY`), và chỉ bật `SPEEDSMS_ACCESS_TOKEN` / `TWILIO_*` khi cần SMS thật (lưu ý chi phí theo tin nhắn).

---

## 2. Lệnh Merge vào `master` và Gắn Tag `hotfix-r06`

> Chỉ chạy khi người dùng cho phép thao tác trên `master` và `git push`.

```powershell
# Cập nhật master mới nhất
git checkout master
git pull origin master

# Merge giữ lịch sử nhánh bằng --no-ff
git merge --no-ff hotfix/r06-security -m "merge: hotfix/r06-security (B0 RBAC, SSRF, fail-closed webhook, UI role guards, forgot-password hardening)"

# Kiểm tra lại test và build ngay trên master sau merge
npx vitest run
npm run build

# Gắn tag đánh dấu bản vá hotfix-r06
git tag -a hotfix-r06 -m "B0 security hotfix release (R-06)"

# Đẩy master và tag lên remote (chỉ chạy sau khi được xác nhận)
git push origin master --tags
```

---

## 3. Kiểm tra sau Deploy (Verification Checklist theo Vai trò)

Thực hiện lần lượt trên môi trường vừa deploy:

### A. Khách ẩn danh (không cookie, cửa sổ ẩn danh)
- [ ] Mở `/order/menu?table=B001`: tải được thực đơn, ảnh món hiển thị bình thường (`/api/orders?catalog=1` và `/api/image-proxy` hoạt động).
- [ ] Thử gọi `/api/ai/customer-chat` ở trang khách QR: phản hồi bình thường.
- [ ] Thử gọi trực tiếp `GET /api/db?table=DSNV` hoặc `GET /api/print/dispatch`: phải nhận HTTP `401`.
- [ ] Thử `POST /api/auth/forgot-password` với email/SĐT không tồn tại và tồn tại: cả hai đều trả HTTP `200` với **cùng một thông điệp chung**, không lộ `username`. Gửi quá 3 lần/liên hệ trả `429`.

### B. Thu ngân (`Thu ngân`)
- [ ] Đăng nhập bằng username hoạt động bình thường.
- [ ] Tạo đơn POS, thanh toán hóa đơn tại `/pos`: hoạt động bình thường.
- [ ] Vào `/orders`: **không thấy** nút Hủy hóa đơn (`Đã hủy`) / Xóa mềm; nếu gọi API hủy hóa đơn trực tiếp nhận `403`.
- [ ] Vào `/kitchen`: **không thấy** nút `"Làm sạch bếp"` (dọn đơn tồn); nếu gọi `POST /api/kitchen/clear-stale` nhận `403` và không mất dữ liệu local.
- [ ] Vào `/reports/staff` và `/reports/comprehensive`: vẫn xem được tên nhân viên trên báo cáo (qua `?fields=minimal`), kiểm tra Network `GET /api/db?table=DSNV&fields=minimal` chỉ trả `username`, `Họ và Tên`, `Chức vụ`, `Phân quyền` (không có `Email`, `Số điện thoại`, `Địa chỉ`).
- [ ] Vào `/nhanvien`: chỉ thấy hồ sơ cá nhân của mình + khung thông báo phạm vi quyền, không thấy nút `"Thêm nhân viên"`.
- [ ] Vào `/settings` (Print Bridge) và bấm Lưu đồng bộ: nhận thông báo tiếng Việt rõ ràng giải thích chỉ Quản lý/Admin mới được đồng bộ Cloud.

### C. Pha chế / Bếp (`Pha chế`)
- [ ] Vào `/kitchen`: xem và cập nhật trạng thái làm món, **thấy** và dùng được nút `"Làm sạch bếp"`.
- [ ] Vào `/menu/nguyenlieu` hoặc `/inventory/transactions`: **không thấy** nút thêm/sửa/xóa/AI nhập kho nhanh; gọi ghi trả `403` và hiện toast tiếng Việt.

### D. Thủ kho (`Thủ kho`)
- [ ] Vào `/menu/nguyenlieu`, `/inventory/transactions`, `/inventory/stocktake`, `/inventory/suppliers`: **thấy** và sử dụng được nút thêm/sửa phiếu kho, kiểm kê, nhà cung cấp và `"Nhập số lượng nhanh bằng AI ✨"`.
- [ ] Vào `/menu/products` hoặc `/menu/cauhinhnguyenlieu`: **không thấy** nút thêm/sửa/xóa món hoặc định mức BOM.

### E. Quản lý (`Quản lý`)
- [ ] Thao tác được toàn bộ thực đơn, BOM, kho, hủy hóa đơn (kiểm toán), lưu cấu hình máy in Cloud, sửa/xóa nhân viên không phải Admin.
- [ ] Vào `/nhanvien`: **không thấy** nút `"Thêm nhân viên"` (chỉ Admin được gọi `/api/auth/create-user`).

### F. Quản trị viên (`Admin`)
- [ ] Vào `/nhanvien`: thấy nút `"Thêm nhân viên"` và tạo được nhân viên mới thành công (`200`/`201`).
- [ ] Cấu hình hệ thống, phân quyền, AI Product Creator, AI Inventory Helper hoạt động đầy đủ.

---

## 4. Quy trình Rollback nhanh nếu có sự cố sau Deploy

### Cách 1: Rollback ngay trên Vercel Dashboard (nhanh nhất ~30 giây)
1. Mở Vercel Dashboard -> Project **H2MilkTea** -> tab **Deployments**.
2. Tìm deployment ổn định ngay trước `hotfix-r06`.
3. Chọn menu `...` -> **Promote to Production** (hoặc **Instant Rollback**).

### Cách 2: Rollback trên Git (`master`) và tự động redeploy
```powershell
# 1. Tìm commit hash của merge commit hotfix-r06 trên master
git log --merges -n 5 --oneline

# 2. Revert merge commit (giữ nguyên nhánh chính -m 1 trỏ về parent master trước merge)
git checkout master
git revert -m 1 <MERGE_COMMIT_SHA>

# 3. Kiểm tra lại build trước khi đẩy
npx vitest run
npm run build

# 4. Đẩy commit revert lên origin/master (chỉ khi cần rollback khẩn cấp và được xác nhận)
git push origin master
```

> **Kế hoạch rebase cho nhánh B1 (`feature/b1-pos-rpc`):**  
> Sau khi `hotfix/r06-security` đã ổn định trên `master`, mới thực hiện `git checkout feature/b1-pos-rpc && git rebase master`. Theo đối chiếu file giữa hai nhánh, hiện **0 file trùng lặp**, tuy nhiên vẫn phải chạy lại `npx vitest run` và `npm run build` sau khi rebase.

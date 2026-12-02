# Giới hạn Đã biết & Nợ Kỹ thuật Sau B0 (`hotfix/r06-security`)

> Tài liệu này tổng hợp các giới hạn thiết kế đã xác định nhưng **chưa sửa đổi schema DB** trong phạm vi hotfix B0 (R-06).

---

## 1. [V9] Cột `DSNV.password` và Nơi lưu Mật khẩu Đăng nhập Thật

### Trạng thái hiện tại
1. **Mật khẩu đăng nhập thật sự nằm ở đâu?**
   - Mật khẩu dùng để đăng nhập thực tế được quản lý và băm (bcrypt) bởi **Supabase Auth (`auth.users`)** thông qua `supabase.auth.signInWithPassword({ email, password })` tại `src/utils/authUtils.ts:1874`.
   - Địa chỉ email đăng nhập trong `auth.users` có dạng `<username>@h2.com` (hoặc email hợp lệ nếu username là email).
2. **Cột `DSNV.password` có chứa mật khẩu không? Rõ hay băm?**
   - **CÓ.** Hiện tại cột `DSNV.password` trong bảng `public."DSNV"` vẫn lưu **mật khẩu dạng chuỗi rõ (plaintext)** mang tính kế thừa (legacy).
   - Hiện chỉ còn một số nhánh phụ/fallback dùng cột này (ví dụ cơ chế Root Admin fallback cục bộ hoặc đổi mật khẩu dự phòng khi chưa tìm thấy user tương ứng trong Auth).
3. **Những nơi trong code đang đọc/ghi vào cột `DSNV.password`:**
   - **Ghi vào `DSNV.password`:**
     - `src/app/api/auth/create-user/route.ts:23` (`sanitizeDsnvRecord`): ghi `password` vào bản ghi `DSNV` khi Admin tạo nhân viên mới.
     - `src/app/api/db/route.ts:378`: khi cập nhật `DSNV`, nếu `cleanData.password` đủ ≥ 6 ký tự thì ghi `password` mới (nếu để trống thì giữ nguyên, không xóa).
     - `src/app/api/auth/change-password/route.ts:167`: cập nhật `DSNV.password` song song với `syncPasswordToSupabaseAuth` (chỉ sau khi đã xác thực session + kiểm tra mật khẩu hiện tại).
     - `src/app/api/auth/forgot-password/route.ts:800-801`: cập nhật `DSNV.password` song song với `syncPasswordToSupabaseAuth` (chỉ ở bước `reset_password` sau khi đã xác thực OTP).
     - `src/app/api/backup/restore/route.ts:83` & `src/app/api/db/manage/route.ts:447`: khôi phục/nhập dữ liệu bảng `DSNV` (mặc định `'123456'` nếu bản ghi backup trống `password`).
   - **Đọc `DSNV.password` / bảo vệ lộ dữ liệu:**
     - `GET /api/db?table=DSNV` (`src/app/api/db/route.ts:193`): **đã `delete safeRow.password`** — tuyệt đối không trả cột `password` qua API GET (và `?fields=minimal` chỉ trả `id`, `Họ và Tên`, `Chức vụ`).
     - `src/app/api/auth/change-password/route.ts:118-145`: đọc để kiểm tra mật khẩu cũ song song với `signInWithPassword` trên Supabase Auth.
     - Các modal UI như `EmployeeForm.tsx` / `profile/page.tsx` giữ state input mật khẩu ở client khi người dùng nhập mới/đổi mật khẩu.

### Hướng xử lý đề xuất (Giai đoạn sau — cần Migration DB)
- Vì cần sửa bảng `DSNV` trên database và đối soát dữ liệu cũ, B0 **chưa đụng schema**:
  1. Xác minh 100% nhân viên thật đang hoạt động đều đã có bản ghi đồng bộ trong `auth.users` (chạy script đồng bộ một lần trên STAGING/Production).
  2. Gỡ bỏ hoàn toàn việc ghi/đọc `DSNV.password` ở `create-user`, `change-password`, `forgot-password`, `api/db`, `backup/restore`, `db/manage`.
  3. Viết migration `ALTER TABLE public."DSNV" DROP COLUMN IF EXISTS password;` kèm file rollback trước khi áp dụng ở giai đoạn hardening tiếp theo.

---

## 2. Một số giới hạn phạm vi B0 khác (Đã biết)
- **Rate limit in-memory:** Các bộ đếm rate limit ở B0 chưa đồng bộ giữa nhiều instance serverless (đã có thiết kế Postgres ở `docs/stable/postgres-rate-limit-design.md`, chưa triển khai).
- **`FLOW-03` (QR Checkout trạng thái cuối `order_status`):** Trên nhánh `hotfix/r06-security`, thanh toán qua RPC cũ đặt `payment_status = 'paid'` nhưng giữ `order_status = 'accepted'` / `kitchen_status = 'ready'` (R-01). Lỗi này đã được tách sang nhánh `feature/b1-pos-rpc` để không gây xung đột với bản vá bảo mật B0.
- **Tích tụ `user_metadata.session_history` gây HTTP `431` (`POST /api/auth/session`):** `POST /api/auth/session` lưu tối đa `MAX_SESSION_HISTORY = 25` phiên đăng nhập ngay trong `auth.users.user_metadata.session_history` (~3,9–4,2 KB). Do `@supabase/ssr` nhúng `user_metadata` vào JWT và cookie `sb-...-auth-token`, người dùng đăng nhập nhiều lần có thể làm header `Cookie` vượt giới hạn mặc định 16 KB của Node HTTP server và nhận lỗi HTTP `431 Request Header Fields Too Large` tại `/api/auth/session` hoặc `/dashboard` (đã ghi nhận thực tế trên `test_thungan` trên STAGING). Cần tách `session_history` ra khỏi `user_metadata` (chuyển về bảng DB riêng hoặc `app_settings`) ở đợt sau B0.

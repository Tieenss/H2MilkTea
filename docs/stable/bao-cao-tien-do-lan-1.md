# Báo cáo Tiến độ & Quản lý Rủi ro — Đợt 1 (Bản Ổn định)

> **Ngày cập nhật:** 03/12/2026  
> **Hệ thống:** H2MilkTea POS & Đặt món QR (`https://h2milktea.vercel.app`)

---

## 1. Tóm tắt Trạng thái Các Nhánh & Bản Phát hành

| Nhánh / Tag | Commit | Trạng thái | Nội dung chính |
|---|---|---|---|
| `master` / `hotfix-r06` | `d0ce13c` | **Đã deploy Production** | Vá toàn diện bảo mật B0 (R-06): RBAC API + UI 6 vai trò, chống SSRF, webhook fail-closed, bảo mật Quên mật khẩu |
| `master` / `hotfix-session-431` | `4cba712` | **Đã merge & push Production** | Vá lỗi HTTP `431` bằng cách chuyển `session_history` từ `auth.users.user_metadata` sang bảng `app_settings` |
| `feature/b1-pos-rpc` | `3d13e45` | **Đã kiểm chứng PASS 100% trên STAGING (sẵn sàng merge `master`)** | Chuẩn hóa RPC thanh toán & chuyển bàn nguyên tử (`pos_pay_order`, `pos_transfer_table_cart`), xử lý tự thích nghi cột `"Hóa đơn chi tiết"` (`jsonb`/`text`), thêm cột `pos_orders.expires_at` |

---

## 2. Các Rủi ro Đã Khắc phục & Kiểm chứng Thực tế

### A. Nhóm Bảo mật & Xác thực (Đã live trên Production)
1. **R-06 — Truy cập & phân quyền API theo vai trò (`401`/`403`):**
   - Tách quyền dùng chung server/client qua `src/lib/security/rolePermissions.ts`, `apiGuards.ts`, `clientRoleUtils.ts`.
   - Khóa `POST /api/auth/create-user` (chỉ Admin), `GET/POST /api/db` (phân quyền từng bảng + chặn vai trò thấp hủy hóa đơn + `?fields=minimal` chỉ trả `id`, `Họ và Tên`, `Chức vụ`), `GET/PUT/POST /api/print/dispatch`, `POST /api/kitchen/clear-stale` (chỉ Quản lý/Admin), `POST /api/ai/product-creator` & `inventory-helper`.
   - Kiểm tra trực tiếp trên `https://h2milktea.vercel.app`: tất cả endpoint nhạy cảm trả `401` khi chưa đăng nhập; các trang công khai `/`, `/order/menu`, `/order/cart`, `/order/status`, `/api/orders?catalog=1` (`99` món) và `/api/image-proxy` hoạt động bình thường (`200`).
2. **Chống SSRF (`/api/image-proxy`):**
   - Áp allowlist domain ảnh (`images.unsplash.com`, `res.cloudinary.com`, `th.bing.com`, `bepos.io`) và chặn IP nội bộ/metadata (`169.254.169.254` → HTTP `403` trên Production).
3. **SePay Webhook Fail-Closed (`/api/payment/sepay-webhook`):**
   - Kiểm tra độ dài token trước `timingSafeEqual`; khi `SEPAY_API_KEY` chưa cấu hình trả `503` (fail-closed) thay vì mở cửa công khai.
4. **Bảo mật Quên mật khẩu (`/api/auth/forgot-password`):**
   - Phản hồi `200` trung tính không lộ tài khoản tồn tại, khóa sau 5 lần nhập sai OTP (`429`), lưu OTP + bộ đếm trong DB `app_settings` (đồng bộ giữa các serverless instance), và **gỡ bỏ hoàn toàn nhánh tự tạo Auth user (`createUser`)** khi yêu cầu ẩn danh gọi `send_otp`.
5. **Lỗi HTTP `431 Request Header Fields Too Large` (`POST /api/auth/session`):**
   - Đã tách 25 bản ghi `session_history` từ `auth.users.user_metadata` sang `app_settings` (`auth_session_history:<userId>`) và tự đặt `session_history: null` trong `user_metadata` để cookie `sb-...-auth-token` luôn nhỏ gọn (`< 512 bytes` metadata).

### B. Nhóm Toàn vẹn Dữ liệu POS & KDS (B1 — Đã rebase lên `master` trên `feature/b1-pos-rpc`)
- **R-01 / R-02:** Chuẩn hóa RPC `pos_pay_order` đặt `order_status='completed'`, `kitchen_status='served'`, chống trùng `idempotencyKey` theo bàn + phiên bản giỏ, và bọc timeout cho `broadcast`.
- **R-05 / R-11:** Đồng bộ cập nhật `table_name` trong `pos_transfer_table_cart` cho màn hình KDS và chuẩn hóa `getSafeStaffUuid`.
- Có sẵn cặp script migration & rollback:
  - Migration: `supabase/migrations/202612020001_pos_rpc_b1_hardening.sql`
  - Rollback: `supabase/rollbacks/202612020001_pos_rpc_b1_hardening.down.sql`

---

## 3. Kết quả Kiểm thử Định lượng

| Hạng mục kiểm thử | Phạm vi / Môi trường | Kết quả |
|---|---|---|
| Unit & Integration Test (`npx vitest run`) | Toàn bộ mã nguồn sau rebase (`feature/b1-pos-rpc`) | **52/52 file — 396/396 tests PASS (`0` lỗi)** |
| Build Production (`npm run build`) | Next.js 15.3.8 + `verify-integrity.mjs` (`375` file) | **PASS (`68/68` trang tĩnh)** |
| Kiểm thử đồng thời B1 (`test-b1-staging-concurrency.mjs`) | STAGING Supabase (`qhvgvoisewsssoouuinq`) sau migration `202612020001` | **PASS 100%** (chuyển bàn cập nhật đúng `table_name`; 2 request thanh toán đồng thời tạo đúng `1` hóa đơn, đơn thứ 2 nhận `idempotent=true`; `pos_orders` đạt `completed/served/paid`) |
| Kiểm thử trình duyệt theo vai trò (`run-manual-role-checklist.mjs`) | STAGING (`feature/b1-pos-rpc` + DB STAGING đã migrate B1) | **29/29 ca phân quyền 6 vai trò PASS**; **4/4 luồng (`FLOW-01`, `FLOW-02`, `FLOW-03`, `FLOW-04`) PASS** |
| Kiểm thử HTTP chỉ đọc sau deploy (`https://h2milktea.vercel.app`) | Vercel (`hotfix-r06` + đã trỏ URL STAGING) | **PASS** (`/`=`200`, `/order/menu`=`200`, `/api/orders?catalog=1`=`200` `99` món, `/api/db`=`401`, `/api/print/dispatch`=`401`, SSRF=`403`, SePay=`503`) |
| Kiểm thử trình duyệt trên Production (`browser` subagent) | `https://h2milktea.vercel.app` (chỉ đọc) | **PASS** (`0` lỗi console, `29/29` ảnh menu HTTP `200`, đăng nhập Admin & Thu ngân thực tế bình thường) |

---

## 4. Rủi ro Còn lại & Kế hoạch Kiểm soát (Giai đoạn tiếp theo)

| Mã / Vấn đề | Mức độ hiện tại | Hướng xử lý & Thao tác cần làm |
|---|---|---|
| Chưa áp DDL Migration B1 lên DB Production (`202612020001_pos_rpc_b1_hardening.sql`) | Trung bình (STAGING đã chạy & test PASS; còn Production) | Chạy `supabase/migrations/202612020001_pos_rpc_b1_hardening.sql` trên **Supabase SQL Editor Production** (ngoài giờ bán) khi merge & deploy `feature/b1-pos-rpc` vào `master`. |
| Log Postgres `42703: column pos_orders.expires_at does not exist` | Thấp (STAGING đã thêm cột `expires_at` trong migration B1 mới nhất; Production cần chạy cùng file SQL B1) | Tự động hết khi chạy `202612020001_pos_rpc_b1_hardening.sql` trên Production (`add column if not exists expires_at timestamptz`). |
| `SEPAY_API_KEY` đang trống trên Production | Thấp (đang fail-closed trả `503`, thu ngân xác nhận thủ công bình thường) | Cấu hình `SEPAY_API_KEY` trong Vercel Environment Variables khi bật lại đối soát chuyển khoản tự động. |
| Rate Limit hiện dùng RAM Node.js (`in-memory`) | Thấp | Triển khai thiết kế Postgres Rate Limit (khóa `IP + table_id / session_id` tránh nghẽn Wi-Fi quán) theo `docs/stable/postgres-rate-limit-design.md`. |
| Cột `DSNV.password` legacy (plaintext) | Thấp (đã `delete` khỏi `GET /api/db`, đăng nhập dùng Supabase Auth) | Đồng bộ 100% nhân viên sang `auth.users` rồi gỡ cột `password` ở đợt migration sau (chi tiết trong `docs/stable/known-limitations.md`). |

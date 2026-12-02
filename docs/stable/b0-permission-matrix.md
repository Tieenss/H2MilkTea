# Ma trận Phân quyền & Đánh giá Trước khi Deploy `hotfix/r06-security` (B0)

---

## 1. Xác minh Luồng Đăng nhập bằng `username` & Quên mật khẩu (không có session)

| Luồng | Mã nguồn thực tế | API / Dịch vụ gọi khi chưa có session | Có gọi API bị B0 khóa (`GET /api/db`, `create-user`, ...) không? | Kết luận |
|---|---|---|---|---|
| **Đăng nhập bằng `username`** | `src/app/login.tsx` → `src/utils/authUtils.ts:1861-1945` (`login()`) | 1) Tự chuẩn hóa `${username}@h2.com` ở client.<br>2) Gọi trực tiếp `supabase.auth.signInWithPassword({ email, password })`.<br>3) Sau khi đăng nhập thành công (đã có cookie phiên Supabase), mới truy vấn `DSNV` và chỉ fallback sang `GET /api/db?table=DSNV` nếu client query lỗi (`authUtils.ts:1929`). | **KHÔNG** gọi khi chưa có session. Ngay cả khi fallback sau đăng nhập với nhân viên thường, `GET /api/db?table=DSNV` sau B0 vẫn trả về **đúng 1 dòng hồ sơ của chính họ**. | **An toàn, không cần tách API mới.** |
| **Quên mật khẩu (3 bước OTP)** | `src/app/login.tsx:95,129,167` → `src/app/api/auth/forgot-password/route.ts` | Gọi `POST /api/auth/forgot-password` (`send_otp`, `verify_otp`, `reset_password`). API này dùng trực tiếp `createAdminSupabaseClient()` trên server. | **KHÔNG** gọi `GET /api/db` hay `/api/auth/change-password`. | **An toàn, hoạt động bình thường khi chưa đăng nhập.** |

---

## 2. Ma trận Phân quyền: Vai trò × Bảng / API × Thao tác (TRƯỚC và SAU B0)

**Chú thích:** `✅` = Cho phép | `👤` = Chỉ xem dòng của chính mình | `❌ 401` = Chưa đăng nhập | `🚫 403` = Không đủ quyền | `⚠️` = Chỉ trừ `update 'Trạng thái': 'Đã hủy'` bị chặn `🚫 403`

### 2.0. Bảng quyền dùng chung duy nhất (`rolePermissions.ts`)
- Từ commit sửa `PC-02`, toàn bộ quy tắc hành động nhạy cảm được gom về một nguồn duy nhất tại `src/lib/security/rolePermissions.ts` (`ROLE_PERMISSION_MATRIX` × `CanonicalRole`).
- Cả `src/lib/security/apiGuards.ts` (API server) lẫn `src/lib/security/clientRoleUtils.ts` (UI client) đều dùng chung `canRolePerform(action, roleInfo)` — đảm bảo không lệch quyền giữa nút trên giao diện và API route.
- Ngoài ra `GET /api/db?table=DSNV&fields=minimal` cho phép các vai trò thấp đọc danh bạ hiển thị tối thiểu chỉ 3 trường (`id`, `Họ và Tên`, `Chức vụ`) cho báo cáo nhân sự mà không lộ `username`, `Phân quyền`, hay PII.

### 2.1. Bảng dữ liệu qua `/api/db` (`GET` & `POST`)

| Bảng / Màn hình UI sử dụng | Thao tác | Ẩn danh | Admin | Quản lý | Thủ kho | Thu ngân | Pha chế / Bếp |
|---|---|---|---|---|---|---|---|
| **`DSNV`** (`/nhanvien`, `/profile`) | `GET` (Trước → **Sau**) | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **👤** | ✅ → **👤** | ✅ → **👤** |
| **`DSNV`** (`/nhanvien`) | `POST` C/U/D | 🚫 403 → **❌ 401** | ✅ → **✅** | ✅ → **✅** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** |
| **`DMHH`** (`/menu/products`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`DMHH`** (`/menu/products`) | `POST` C/U/D | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| **`CAUHINH`** (`/menu/cauhinhnguyenlieu`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`CAUHINH`** (`/menu/cauhinhnguyenlieu`) | `POST` C/U/D | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| **`NGUYENLIEU` / `NHACUNGCAP` / `NHAPXUATKHO` / `KIEMKEKHO`** (`/menu/nguyenlieu`, `/inventory/*`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`NGUYENLIEU` / `NHACUNGCAP` / `NHAPXUATKHO` / `KIEMKEKHO`** | `POST` C/U/D | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| **`DSBAN`** (`/tables`, `/pos`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`DSBAN`** (`/tables`) | `POST` Create / Delete | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| **`DSBAN`** (`/pos` đổi trạng thái bàn) | `POST` Update | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`KHACHHANG`** (`/khachhang`, `/pos`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`KHACHHANG`** (`/khachhang`, `/pos` tích điểm/tạo khách) | `POST` Create / Update | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`KHACHHANG`** (`/khachhang`) | `POST` Delete | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| **`HOADON`** (`/orders`, `/reports/*`, `/pos`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`HOADON`** (`/pos`, `/orders` thu nợ) | `POST` Create / Update thường | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **⚠️** | ✅ → **⚠️** |
| **`HOADON`** (`/orders` lách hủy qua `update`) | `POST` Update `'Trạng thái': 'Đã hủy'` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| **`HOADON`** (`/orders` hủy hóa đơn) | `POST` Delete (soft) | 🚫 403 → **❌ 401** | ✅ → **✅** | ✅ → **✅** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** |
| **`HOADON`** (`forceHardDelete: true`) | `POST` Delete (cứng) | 🚫 403 → **❌ 401** | ✅ → **✅** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** | 🚫 403 → **🚫 403** |
| **`HOADONDETAIL`** (`/orders`, `/reports/*`) | `GET` | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| **`HOADONDETAIL`** | `POST` Delete | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |

*(Ghi chú: Luồng khách ẩn danh `/order/*` đọc menu qua `GET /api/orders?catalog=1` và thông tin bàn qua `/api/customer-order/validate-table`, không dùng `/api/db`.)*

### 2.2. Các API nghiệp vụ khác trong phạm vi B0

| Endpoint & Màn hình UI | Thao tác | Ẩn danh | Admin | Quản lý | Thủ kho | Thu ngân | Pha chế / Bếp |
|---|---|---|---|---|---|---|---|
| `POST /api/auth/create-user` (`/nhanvien`) | Tạo tài khoản nhân viên | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| `POST /api/auth/change-password` (`/profile`) | Đổi mật khẩu chính mình *(rate limit 5/15p)* | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| `POST /api/auth/change-password` | Đổi mật khẩu người khác | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| `GET /api/print/dispatch` (`/pos`, `/receipt-settings`) | Đọc cấu hình / claim hàng đợi in | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| `PUT /api/print/dispatch` (`/receipt-settings`) | Lưu cấu hình máy in Cloud | ❌ 401 → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| `POST /api/print/dispatch` (`/pos`) | Gửi lệnh in từ xa | ❌ 401 → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** |
| `POST /api/kitchen/clear-stale` (`/kitchen`) | Dọn toàn bộ đơn bếp tồn đọng | ❌ 401 → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| `POST /api/ai/product-creator` (`/menu/products`) | AI tạo món *(rate limit 10/p)* | ✅ → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| `POST /api/ai/inventory-helper` (`/menu/nguyenlieu`) | AI nhập/xuất kho *(rate limit 10/p)* | ❌ 401 → **❌ 401** | ✅ → **✅** | ✅ → **✅** | ✅ → **✅** | ✅ → **🚫 403** | ✅ → **🚫 403** |
| `POST /api/payment/sepay-webhook` | Nhận webhook SePay *(cần `SEPAY_API_KEY`)* | Fail-open → **503/401/200** | - | - | - | - | - |
| `GET /api/image-proxy` | Proxy ảnh từ 4 host `DMHH` | Mở rộng → **Allowlist 4 host, ≤5MB, không SVG/redirect** | - | - | - | - | - |

### 2.3. Các quyền vận hành hằng ngày mà B0 vừa chặn / thu hẹp (Cần nắm rõ trước khi deploy)

1. **Pha chế / Bếp trên `/kitchen`:** Nút **"Dọn đơn tồn đọng"** (`POST /api/kitchen/clear-stale`) trước đây nhân viên pha chế bấm được; sau B0 chỉ **Admin / Quản lý** mới bấm được (`403` với Pha chế). Pha chế vẫn xem đơn và chuyển trạng thái pha chế từng đơn bình thường.
2. **Quản lý trên `/nhanvien`:** Trước B0, bất kỳ ai cũng gọi được `POST /api/auth/create-user`; sau B0 **chỉ `Admin`** mới tạo được tài khoản Auth mới (`Quản lý` bị `403`, nhưng vẫn sửa/cập nhật bảng `DSNV` qua `POST /api/db`).
3. **Thu ngân / Nhân viên trên `/receipt-settings`:** Không còn lưu được cấu hình máy in Cloud qua `PUT /api/print/dispatch` (`403`), chỉ **Admin / Quản lý** được sửa. Thu ngân vẫn đọc cấu hình (`GET`) và bấm in trên `/pos` (`POST`) bình thường.
4. **Thu ngân / Nhân viên trên `/orders`:** Bị chặn tuyệt đối trò lách hủy hóa đơn bằng `POST /api/db` (`action: 'update'` đặt `'Trạng thái': 'Đã hủy'` → `403`).
5. **Thu ngân / Nhân viên / Pha chế với Menu, BOM, Kho, Bàn, Khách:** Không còn ghi/xóa `DMHH`, `CAUHINH`, 4 bảng kho (`NGUYENLIEU`, `NHACUNGCAP`, `NHAPXUATKHO`, `KIEMKEKHO`), tạo/xóa `DSBAN`, xóa `KHACHHANG`, hay gọi AI Tạo món & AI Kho (`403`). **Vẫn giữ đầy đủ quyền bán hàng hằng ngày:** thanh toán `/api/pos/checkout`, cập nhật trạng thái bàn (`DSBAN update`), thêm/sửa tích điểm `KHACHHANG`.
6. **Tất cả nhân viên thường xem `DSNV`:** Trước đây `GET /api/db?table=DSNV` trả về toàn bộ danh sách nhân viên (ẩn password nhưng lộ SĐT, email, địa chỉ đồng nghiệp); sau B0 chỉ thấy **đúng 1 dòng hồ sơ của chính mình**.

---

## 3. Biến môi trường Vercel Production cần có trước khi deploy B0

| Biến môi trường | Bắt buộc? | Hành vi khi thiếu trên Production | Ghi chú cho Production |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Bắt buộc** | Mọi xác thực & truy vấn DB lỗi `503` / không login được | URL project Supabase Production |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Bắt buộc** | `getAuthenticatedStaff` trả `null` → toàn bộ API trả `401` | Anon key của Production |
| `SUPABASE_SERVICE_ROLE_KEY` | **Bắt buộc** | API trả `503` (`Dịch vụ chưa cấu hình`) | Secret key server-only |
| `SEPAY_API_KEY` | **Bắt buộc** *(mới ở B0)* | `POST /api/payment/sepay-webhook` **fail-closed trả `503`** (không nhận thanh toán tự động) | Khớp với API Key trên dashboard SePay; **phải set trước khi deploy** |
| `GEMINI_API_KEY` | **Bắt buộc cho AI** | Chat AI báo fallback/lỗi, AI tạo món & AI kho trả `500` | Key Gemini API |
| `GEMINI_MODEL` | Tùy chọn | Mặc định dùng `gemini-2.5-flash` (`pipeline.ts:17`) | Giữ mặc định hoặc đặt model mong muốn |
| `FEATURE_QR_TOKEN` | Tùy chọn *(mặc định tắt)* | Nếu thiếu hoặc `!== 'true'`: không kiểm tra chữ ký HMAC QR (chỉ rate limit) | Để `false` nếu chưa in lại QR có chữ ký |
| `QR_HMAC_SECRET` | **Bắt buộc nếu bật `FEATURE_QR_TOKEN=true`** | Nếu thiếu sẽ rơi về chuỗi mặc định `'h2milktea-qr-default-secret'` (kém an toàn) | Tạo chuỗi ngẫu nhiên ≥ 32 ký tự |
| `NEXTAUTH_SECRET` | Khuyên đặt | `qr/token.ts` dùng làm fallback cho `QR_HMAC_SECRET` | Chuỗi bí mật ≥ 32 ký tự |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` *(hoặc `SMTP_*` / `GMAIL_*`)* | Tùy chọn | Quên mật khẩu qua Email không gửi được mail thật | Cần nếu dùng OTP Email |
| `TWILIO_*` / `SPEEDSMS_*` / `SMS_WEBHOOK_*` | Tùy chọn | Quên mật khẩu qua SĐT không gửi được SMS thật | Cần nếu dùng OTP SMS |

---

## 4. Đề xuất Rate Limit bền vững không tốn phí bằng Postgres *(Chỉ đề xuất, chưa triển khai)*

Hiện cả 5 điểm rate limit (`customer-chat`, `change-password`, `product-creator`, `inventory-helper`, đơn QR) đang dùng `Map` in-memory → mất đếm khi cold start hoặc lệch giữa các instance serverless Vercel.

- **Giải pháp 0đ (dùng chính Supabase Postgres hiện có):**
  1. Tạo bảng `public.api_rate_limits (key text primary key, count integer not null, window_start timestamptz not null)`.
  2. Tạo 1 hàm RPC nguyên tử `public.check_rate_limit(p_key text, p_window_seconds integer, p_max_requests integer)`:
     - Dùng `INSERT INTO public.api_rate_limits ... ON CONFLICT (key) DO UPDATE` để nguyên tử reset `count = 1` nếu `window_start + interval <= now()`, ngược lại tăng `count = count + 1`, rồi trả về `{ allowed: count <= p_max_requests, remaining, retry_after_sec }`.
  3. Tạo 1 wrapper async `checkRateLimitPersistent(supabaseAdmin, key, windowSec, maxReq)` ở `src/lib/security/apiGuards.ts` thay cho in-memory `Map` ở 5 route trên (vẫn giữ in-memory làm fallback nếu DB timeout).
  4. Bổ sung job/câu lệnh dọn định kỳ các dòng hết hạn (`where window_start < now() - interval '1 day'`) hoặc xóa ngẫu nhiên 1% mỗi lần gọi.
- **Ưu điểm:** Miễn phí hoàn toàn (không cần thêm Upstash/Redis), đồng bộ xuyên suốt mọi Vercel instance, nguyên tử chống race condition ở mức DB.
- **Nhược điểm:** Mỗi request bị giới hạn tốn thêm 1 round-trip nhẹ (~5–15ms) tới Postgres.
- **Ước lượng công sức:** **~0.5 – 1 ngày** (viết 1 migration + rollback, cập nhật `apiGuards.ts` + 5 API route + test đơn vị/Staging).

---

## 5. Kế hoạch Merge & Rebase (`hotfix/r06-security` → `master` → rebase `feature/b1-pos-rpc`)

### 5.1. Kiểm tra xung đột thực tế
- **Giao cắt file giữa `hotfix/r06-security` (bộ bảo mật B0 + UI role guards + docs) và `feature/b1-pos-rpc` (14 file):** **`0` file trùng nhau.**
- **Kết luận:** Quá trình merge `hotfix/r06-security` vào `master` và rebase `feature/b1-pos-rpc` lên `master` dự kiến **không có xung đột Git (clean fast-forward / clean rebase)**.
- *Lưu ý xung đột ngữ nghĩa cần kiểm tra lại sau khi gộp:*
  - Đảm bảo `feature/b1-pos-rpc` sau rebase giữ nguyên toàn bộ kiểm tra `401`/`403`/rate limit của B0, đặc biệt `POST /api/orders` (luồng QR) không bị ảnh hưởng khi đi chung với thay đổi `PATCH /api/orders` của B1.

### 5.2. Thứ tự lệnh thực hiện (sau khi bạn xác nhận)
```bash
# 1. Đưa hotfix/r06-security vào master (từ commit gốc c2655ce -> fast-forward sạch)
git checkout master
git merge --no-ff hotfix/r06-security -m "merge: hotfix/r06-security (B0 security hardening)"

# 2. Rebase feature/b1-pos-rpc lên master mới (để B1 chạy trên nền đã có B0)
git checkout feature/b1-pos-rpc
git rebase master

# 3. Kiểm tra lại toàn bộ sau khi gộp trên feature/b1-pos-rpc
npx vitest run
npm run build
```
*(Nếu bạn muốn deploy riêng `hotfix/r06-security` lên Production trước khi đụng tới `master`, có thể deploy trực tiếp từ nhánh `hotfix/r06-security`, sau đó mới merge vào `master` và rebase `feature/b1-pos-rpc`.)*

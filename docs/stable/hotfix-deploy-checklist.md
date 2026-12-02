# Checklist Triển khai & Kiểm tra Hồi quy — `hotfix/r06-security` (B0)

## 1. Biến môi trường bắt buộc trên Production (Vercel / Server)

1. **`SEPAY_API_KEY` (BẮT BUỘC cho nhánh hotfix này):**
   - `POST /api/payment/sepay-webhook` đã chuyển sang cơ chế **fail-closed**: nếu thiếu `SEPAY_API_KEY`, webhook trả `503` thay vì cho qua không kiểm tra.
   - **Phải cấu hình `SEPAY_API_KEY` trên môi trường Production trước khi deploy code** và khớp với API Key khai báo trên trang quản trị SePay.
2. **`FEATURE_QR_TOKEN` & `QR_HMAC_SECRET`:**
   - **Mặc định hiện tại:** Tắt (`false` trong `.env.example` và không kích hoạt nếu không bằng `'true'`; riêng `.env.local` Staging đang đặt `FEATURE_QR_TOKEN=true`).
   - **Lưu ý vận hành thực tế (`src/app/api/orders/route.ts:81-90`):** Hiện tại ngay cả khi `FEATURE_QR_TOKEN=true`, nếu token cũ/lệch vẫn có nhánh self-healing bỏ qua để không làm rớt đơn khách nếu bàn đã được `resolveTableFlexible` nhận diện hợp lệ.
   - **Cấu hình trên Production:**
     - Nếu quán chưa in lại thẻ QR ký HMAC: đặt `FEATURE_QR_TOKEN=false`.
     - Nếu muốn bật xác thực chữ ký QR trên Production: cấu hình `FEATURE_QR_TOKEN=true`, **bắt buộc đặt `QR_HMAC_SECRET`** (chuỗi bí mật riêng, không dùng secret mặc định `h2milktea-qr-default-secret` trong `src/lib/qr/token.ts:3`), và in lại toàn bộ mã QR bàn từ trang `/tables`.

## 2. Xác minh Luồng Khách QR ẩn danh & Host Ảnh `DMHH`

- **Thực đơn cho khách ẩn danh (`/order/menu`, `/order/cart`, `/order/status`):**
  - Khách không đăng nhập **không gọi `GET /api/db`**. Các trang `/order/*` lấy dữ liệu qua các endpoint công khai chuyên biệt:
    - Thực đơn: `GET /api/orders?catalog=1`
    - Xác thực bàn & giỏ đang phục vụ: `GET /api/customer-order/validate-table`, `GET /api/customer-order/table-cart`
    - Đặt/xem/hủy đơn & gọi nhân viên: `POST /api/orders`, `GET /api/orders?token=...`, `POST /api/orders/cancel`, `POST /api/customer-order/service-call`
    - Hỏi đáp AI & FAQ: `POST /api/ai/customer-chat`, `GET /api/ai/faq`
  - Do đó việc khóa `GET /api/db` bằng `401` hoàn toàn **không ảnh hưởng** khách ẩn danh.
- **Host ảnh thực tế trong bảng `DMHH` & Allowlist của `/api/image-proxy`:**
  - Thống kê từ `DMHH.json` & Staging `DMHH`: `res.cloudinary.com` (25), `th.bing.com` (2), `bepos.io` (2), `placeholder.com` (24 — bị lọc thành UI fallback trong `imageUtils.ts`), cộng thêm `images.unsplash.com` (preset AI Product Creator).
  - `ALLOWED_HOSTS` trong `src/app/api/image-proxy/route.ts` chỉ mở đúng 4 host hợp lệ: `images.unsplash.com`, `res.cloudinary.com`, `th.bing.com`, `bepos.io`.

## 3. Lưu trữ & Độ bền Rate Limit trên Serverless

Toàn bộ các bộ rate limit hiện tại đều lưu trong **`Map` in-memory trên từng tiến trình Node.js**:
- `change-password` (`src/app/api/auth/change-password/route.ts` → `apiGuards.ts`: 5 lần / 15 phút)
- `ai/product-creator` (`src/app/api/ai/product-creator/route.ts` → `apiGuards.ts`: 10 lần / phút)
- `ai/inventory-helper` (`src/app/api/ai/inventory-helper/route.ts` → `apiGuards.ts`: 10 lần / phút)
- `ai/customer-chat` (`src/app/api/ai/customer-chat/route.ts`: 15 lần / phút / IP)
- Tạo đơn QR (`src/lib/qr/token.ts`: 5 đơn / phút / IP + bàn)

**Kết luận về độ bền:** **KHÔNG bền vững giữa các instance serverless** (Vercel Functions) và bị reset khi cold start hoặc scale ra nhiều container song song. Mức này đủ để chống spam cơ bản trên 1 instance/đồ án; nếu cần chặn tuyệt đối ở tải cao Production, cần nâng cấp lên Redis (ví dụ Upstash Ratelimit) trong giai đoạn sau.

## 4. Thứ tự Deploy

1. Sao lưu danh sách biến môi trường hiện hành trên Production.
2. Thêm / xác nhận `SEPAY_API_KEY` (và `FEATURE_QR_TOKEN` / `QR_HMAC_SECRET` nếu dùng) trên môi trường Production.
3. Deploy nhánh `hotfix/r06-security` lên Staging → chạy checklist kiểm tra nhanh mục 5.
4. Deploy nhánh `hotfix/r06-security` lên Production (không có migration DB trong gói B0).

## 5. Danh mục Kiểm tra nhanh sau Deploy (Smoke Test)

- [ ] **Đăng nhập:** Đăng nhập bằng tài khoản `Admin` và tài khoản `Thu ngân` thành công; vào `/dashboard`.
- [ ] **Khóa API chưa đăng nhập (mở cửa sổ ẩn danh):**
  - `GET /api/db?table=HOADON` → trả `401`.
  - `POST /api/auth/create-user` → trả `401`.
  - `GET /api/print/dispatch?claim=1` → trả `401`.
  - Nhân viên thường tạo tài khoản / sửa menu `DMHH` / hủy `HOADON` qua `POST /api/db` → trả `403`.
- [ ] **POS tại quầy:** Chọn bàn, thêm món, thanh toán tiền mặt/VietQR tạo hóa đơn bình thường.
- [ ] **KDS (`/kitchen`):** Nhận đơn mới từ POS, đổi trạng thái pha chế; nút dọn đơn chỉ hoạt động với Quản lý/Admin.
- [ ] **Đặt món QR ẩn danh (trình duyệt ẩn danh, không cookie):**
  - Mở `/order/menu?table=BAN01` → tải đủ danh sách món & ảnh sản phẩm không lỗi 401/403.
  - Mở `/order/cart` và đặt thử 1 đơn → chuyển sang `/order/status` thấy trạng thái đơn.
  - Mở khung AI Khách hàng (`/api/ai/customer-chat`) → hỏi món / giá trả lời bình thường.
- [ ] **Ảnh sản phẩm:** Ảnh từ `res.cloudinary.com`, `images.unsplash.com` hiển thị bình thường qua `imageUtils` & `/api/image-proxy`; thử URL lạ (vd `https://example.com/a.png`) trả `403`.
- [ ] **Thanh toán SePay Webhook:** Gửi test webhook kèm đúng `Authorization: Apikey <SEPAY_API_KEY>` trả `200`; sai key trả `401`.

## 6. Quy trình Rollback

Nếu phát hiện lỗi chặn nhầm nghiệp vụ sau deploy:
1. **Rollback tức thì (khuyến nghị < 1 phút):** Trên Vercel Dashboard → **Deployments** → chọn bản deployment ổn định ngay trước đó → **Promote to Production**.
2. **Rollback bằng Git:** Chạy `git revert <commit_hash>` trên nhánh phát hành và deploy lại.
3. Nhánh `hotfix/r06-security` **không thay đổi schema database**, nên rollback ứng dụng hoàn toàn an toàn và không cần xử lý dữ liệu.

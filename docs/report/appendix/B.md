# Phụ lục B. Danh mục 35 API Route và Bảng truy vết Use Case

## B.1. Danh mục 35 API Route trong mã nguồn

| STT | Route API | Phương thức | Kiểm tra phiên (`getAuthenticatedStaff`) | Kiểm tra vai trò (`getStaffRole`) | Ghi chú bảo vệ |
|---|---|---|---|---|---|
| 1 | `/api/ai/audit` | GET, POST | Có | Không | Ghi/đọc log AI |
| 2 | `/api/ai/chat` | POST | Có | Có | Rate Limit 20 req/phút, Guardrails |
| 3 | `/api/ai/customer-chat` | POST | Không (Public QR) | Không | Phục vụ khách tại bàn |
| 4 | `/api/ai/faq` | GET, PUT | Có | Có (`isAdmin`) | Chỉ Admin được PUT |
| 5 | `/api/ai/inventory-helper` | POST | **Không** | **Không** | Cần bổ sung auth (`issues.md`) |
| 6 | `/api/ai/product-creator` | POST | Có | Không | Kiểm tra phiên/cookie |
| 7 | `/api/ai/rag` | GET, PUT | Có | Có (`isAdmin` / `Quản lý`) | Chỉ Admin/Quản lý được PUT |
| 8 | `/api/ai/settings` | GET, PUT | Có | Có (`isAdmin`) | Chỉ Admin được PUT |
| 9 | `/api/auth/change-password` | POST | Không | Không | Tự kiểm tra mật khẩu cũ |
| 10 | `/api/auth/create-user` | POST | **Không** | **Không** | Dùng Admin client, cần bổ sung auth |
| 11 | `/api/auth/forgot-password` | POST | Không (Public) | Không | Xác thực OTP Email/SMS |
| 12 | `/api/auth/session` | GET, POST, PUT, DELETE | Không (Auth endpoint) | Không | Đăng nhập, kiểm tra/thu hồi phiên |
| 13 | `/api/backup/export` | GET | **Không** | **Không** | Ẩn `DSNV.password`, cần bổ sung auth |
| 14 | `/api/backup/restore` | POST | Có | Có (`isAdmin`) | Chỉ Admin được phục hồi |
| 15 | `/api/customer-order` | POST | Không (Public QR) | Không | Tạo đơn QR khách |
| 16 | `/api/customer-order/service-call` | POST | Không (Public QR) | Không | Gọi nhân viên tại bàn |
| 17 | `/api/customer-order/table-cart` | GET | Không (Public QR) | Không | Đọc giỏ tạm bàn |
| 18 | `/api/customer-order/validate-table` | GET | Không (Public QR) | Không | Kiểm tra trạng thái bàn |
| 19 | `/api/db` | GET, POST | Có | Có | Ẩn `DSNV.password`, chặn hủy đơn non-Admin |
| 20 | `/api/db/manage` | POST | Có | Có | Quản trị bản ghi theo quyền |
| 21 | `/api/image-proxy` | GET | Không (Public) | Không | Proxy ảnh thực đơn |
| 22 | `/api/orders` | GET, POST, PATCH | Có (PATCH/GET) | Không | Rate Limit 5/phút, `verifyTableQrToken` |
| 23 | `/api/orders/cancel` | POST | Không (dùng `trackingToken`) | Không | Kiểm tra `trackingToken` & `status_version` |
| 24 | `/api/pos/cart-draft` | GET, POST, PUT, DELETE | Có | Không | Khóa lạc quan OCC (`version`) |
| 25 | `/api/pos/checkout` | POST | Có | Có | Gọi RPC `pos_pay_order` |
| 26 | `/api/pos/orders` | GET, DELETE | Có | Không | Hộp thư đơn QR & dọn đơn quá hạn |
| 27 | `/api/pos/orders/decision` | POST | Có | Không | Duyệt/từ chối theo `status_version` |
| 28 | `/api/pos/transfer-table` | POST | Có | Không | Gọi RPC `pos_transfer_table_cart` |
| 29 | `/api/print/dispatch` | GET, PUT, POST | Có | Không | Hàng đợi in Print Bridge |
| 30 | `/api/settings/features` | GET, POST, PUT | Có | Có | Bật/tắt Feature Flags |
| 31 | `/api/kitchen/clear-stale` *(pages)* | POST | Có | Không | Dọn đơn cũ KDS |
| 32 | `/api/kitchen/new-order` *(pages)* | POST | Không | Không | Đẩy đơn mới KDS |
| 33 | `/api/kitchen/orders` *(pages)* | GET | Có | Không | Lấy hàng đợi đơn `accepted` |
| 34 | `/api/kitchen/update-order` *(pages)* | POST | Có | Không | Cập nhật `kitchen_status` |
| 35 | `/api/payment/sepay-webhook` *(pages)* | POST | Không (Webhook) | Không | Xác thực khóa bí mật SePay header |

## B.2. Bảng truy vết Use Case ↔ API Route ↔ Tệp mã nguồn

| Mã UC | Tên Use Case | API Route liên quan | Tệp mã nguồn chính |
|---|---|---|---|
| UC-01 | Đặt món và thanh toán POS | `/api/pos/cart-draft`, `/api/pos/checkout`, `/api/payment/sepay-webhook` | `src/lib/cart/mergeCart.ts`, `supabase/migrations/202610180004_pos_core_rpc.sql` |
| UC-02 | Chuyển/gộp bàn | `/api/pos/transfer-table` | `src/app/api/pos/transfer-table/route.ts`, `pos_transfer_table_cart` |
| UC-03 | Đặt món QR và duyệt đơn | `/api/orders`, `/api/pos/orders`, `/api/pos/orders/decision` | `src/lib/qr/token.ts`, `src/app/api/orders/route.ts` |
| UC-04 | Điều phối KDS | `/api/kitchen/orders`, `/api/kitchen/update-order`, `/api/kitchen/clear-stale` | `src/pages/api/kitchen/orders.ts`, `src/app/(dashboard)/kitchen/` |
| UC-05 | Ra lệnh Trợ lý AI | `/api/ai/chat`, `/api/ai/audit` | `src/lib/ai/pipeline.ts`, `src/lib/ai/ruleEngine.ts`, `src/lib/ai/security.ts` |
| UC-06 | Theo dõi và hủy đơn QR | `/api/orders`, `/api/orders/cancel` | `src/app/api/orders/cancel/route.ts`, `src/app/order/status/` |
| UC-07 | Quản lý kho, BOM & dự báo | `/api/db`, `/api/db/manage` | `src/app/(dashboard)/menu/cauhinhnguyenlieu/`, `src/app/(dashboard)/inventory/forecast/` |
| UC-08 | Cấu hình & giám sát AI | `/api/ai/settings`, `/api/ai/faq`, `/api/ai/rag`, `/api/ai/audit` | `src/app/api/ai/settings/route.ts`, `src/app/(dashboard)/settings/ai/` |
| UC-09 | Quản lý thực đơn & sơ đồ bàn | `/api/db`, `/api/db/manage`, `/api/ai/product-creator` | `src/app/(dashboard)/tables/`, `src/app/(dashboard)/menu/products/` |
| UC-10 | Quản lý nhân sự & phiên | `/api/auth/create-user`, `/api/auth/session` | `src/app/api/auth/session/route.ts`, `src/app/(dashboard)/nhanvien/` |
| UC-11 | Báo cáo doanh thu & hủy hóa đơn | `/api/db`, `/api/db/manage` | `src/app/(dashboard)/reports/`, `src/app/(dashboard)/orders/` |
| UC-12 | Sao lưu và phục hồi dữ liệu | `/api/backup/export`, `/api/backup/restore` | `src/app/api/backup/export/route.ts`, `src/app/api/backup/restore/route.ts` |
| UC-13 | Tra cứu và tích điểm khách hàng | `/api/db`, `/api/pos/checkout` | `src/app/(dashboard)/khachhang/` |
| UC-14 | In tem ly và tra công thức | `/api/print/dispatch` | `scripts/print-bridge/h2-print-bridge.mjs`, `src/types/labelSettings.ts` |
| UC-15 | Gọi nhân viên và hỏi đáp FAQ | `/api/customer-order/service-call`, `/api/ai/customer-chat` | `src/app/api/customer-order/service-call/route.ts` |
| UC-16 | Đăng nhập và kiểm tra phân quyền | `/api/auth/session`, `/api/auth/change-password`, `/api/auth/forgot-password` | `src/middleware.ts`, `src/lib/supabase/server.ts` |

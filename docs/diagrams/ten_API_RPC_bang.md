# Danh mục API, RPC, Bảng CSDL và Kết quả Xác minh Mã nguồn H2MilkTea

> Nguồn sự thật: Mã nguồn thực tế tại `D:\Documents\H2MilkTea` (`src/app/api/`, `src/pages/api/`, `src/middleware.ts`, `src/lib/`, `supabase/migrations/`, `tests/`).

---

## 1. Danh mục API Routes thực tế

### 1.1. Next.js App Router (`src/app/api/` — 33 route files)

| Nhóm | Route | Methods | Bảng / Dịch vụ chính | Ghi chú xác minh |
| :--- | :--- | :--- | :--- | :--- |
| **Xác thực & Nhân sự** | `/api/auth/session` | `GET`, `POST`, `PUT`, `DELETE` | Supabase Auth (`user_metadata`) + `app_settings` | Đăng ký phiên, kiểm tra `active_session_id`, `action=list`, thu hồi phiên (`revoked_by_admin`), `enforce_single_device_session`. |
| | `/api/auth/create-user` | `POST` | Supabase Auth Admin + `DSNV` | Kiểm tra phiên (`401`) + quyền Admin/Quản lý (`403`), tạo/đồng bộ Auth user + upsert `DSNV`. Trả `400/401/403/500/503`. |
| | `/api/auth/change-password` | `POST` | Supabase Auth + `DSNV` | Đổi mật khẩu người dùng. Trả `400/401/500`. |
| | `/api/auth/forgot-password` | `POST` | Supabase Auth + `DSNV` | Khôi phục/đặt lại mật khẩu. Trả `400/404/500`. |
| | `/api/auth/register` | `POST` | Supabase Auth + `DSNV` | Đăng ký tài khoản. |
| **Bán hàng POS lõi** | `/api/pos/cart-draft` | `GET`, `PUT`, `DELETE` | `pos_cart_drafts` | Đồng bộ giỏ tạm theo `table_id` dùng **OCC `version`** (trả HTTP **`409`** khi lệch phiên bản). |
| | `/api/pos/checkout` | `POST` | RPC `pos_pay_order`, `HOADON`, `HOADONDETAIL`, `DSBAN`, `pos_cart_drafts`, `pos_orders`, `DMHH`, `CAUHINH`, `NGUYENLIEU` | Kiểm toán BOM (Soft ERP Audit), chống lặp bằng `idempotency_key`, trừ `NGUYENLIEU['Số lượng tồn']`. |
| | `/api/pos/transfer-table` | `POST` | RPC `pos_transfer_table_cart`, `pos_cart_drafts`, `DSBAN`, `pos_orders` | Khóa bàn theo thứ tự tăng dần (`IDBAN`), chuyển hoặc gộp giỏ, trả bàn nguồn về `Trống`. |
| | `/api/pos/orders` | `GET`, `POST` | `pos_orders` | Lấy danh sách / tạo đơn trên POS. |
| | `/api/pos/orders/decision` | `POST` | `pos_orders`, `pos_cart_drafts`, `app_settings` | Duyệt (`accept` -> `accepted`) hoặc Từ chối (`reject` -> `rejected` kèm lý do). Trả **`409`** nếu đơn đã được máy khác xử lý. |
| **Đặt món QR & KDS** | `/api/orders` | `GET`, `POST`, `PATCH` | `pos_orders`, `DSBAN`, `DMHH`, `src/lib/qr/token.ts` | Đơn QR mới gửi qua đây (`source='QR_TABLE'`). Giới hạn **5 đơn/phút/IP+bàn** (`429`). Có kiểm tra `verifyTableQrToken` khi `FEATURE_QR_TOKEN='true'`. `idempotency_key` chống gửi trùng. |
| | `/api/orders/cancel` | `POST` | `pos_orders` | Khách hủy đơn qua `tracking_token` khi còn `awaiting_confirmation` -> `cancelled_by_customer`. |
| | `/api/customer-order` | `POST` | — | **Đã ngừng (HTTP `410 Gone`)**, báo client tải lại để gửi sang `/api/orders`. |
| | `/api/customer-order/validate-table` | `GET` | `DSBAN`, `src/lib/qr/token.ts` | Kiểm tra bàn hợp lệ / trả danh sách bàn hoạt động + sinh `qrToken`. |
| | `/api/customer-order/table-cart` | `GET` | `pos_cart_drafts`, `pos_orders` | Cho phép khách xem món đang phục vụ tại bàn. |
| | `/api/customer-order/service-call` | `POST` | Realtime / thông báo | Gọi nhân viên hỗ trợ tại bàn. |
| **Trợ lý AI & RAG** | `/api/ai/chat` | `POST` | `ai_audit_logs`, `app_settings`, `DMHH`, `DSBAN`, Gemini API | Pipeline 2 tầng: Guardrails -> Rule Engine (<1 ms) -> Gemini (`gemini-2.5-flash`) + RAG -> trả thẻ Preview Diff (`previewed`). |
| | `/api/ai/customer-chat` | `POST` | `DMHH`, `app_settings`, RAG | Trợ lý hỏi đáp thực đơn cho khách hàng QR. |
| | `/api/ai/audit` | `GET`, `POST` | `ai_audit_logs` | `GET`: Admin/Quản lý xem log (`403` nếu sai vai trò). `POST`: ghi nhận `confirmed` / `rejected`. |
| | `/api/ai/settings` | `GET`, `PUT` | `app_settings` | `PUT`: chỉ Admin (`403` nếu không phải Admin) cập nhật `ai_assistant_enabled`. |
| | `/api/ai/faq` | `GET`, `POST`, `PUT`, `DELETE` | `app_settings` / KB | Quản lý câu hỏi thường gặp (FAQ). |
| | `/api/ai/rag` | `GET`, `POST`, `DELETE` | RAG knowledge store | Quản lý kho tri thức cẩm nang quán. |
| | `/api/ai/inventory-helper` | `POST` | `NGUYENLIEU`, Gemini | Nhập nhanh kho qua ngôn ngữ tự nhiên. |
| | `/api/ai/product-creator` | `POST` | `DMHH`, `CAUHINH`, Gemini | Gợi ý tạo món và định mức BOM bằng AI. |
| **Dữ liệu, In & Cấu hình** | `/api/db` | `GET`, `POST` | 11 bảng nghiệp vụ (whitelist) | CRUD đồng bộ bảng (`HOADON`, `HOADONDETAIL`, `NGUYENLIEU`, `CAUHINH`, `NHAPXUATKHO`, `KIEMKEKHO`, `NHACUNGCAP`, `DSNV`, `DSBAN`, `DMHH`, `KHACHHANG`). Ẩn cột `password` của `DSNV`. |
| | `/api/db/manage` | `POST` | Schema/dữ liệu | Tác vụ quản trị CSDL nội bộ. |
| | `/api/backup/export` | `GET` | 11 bảng + mở rộng | Xuất file sao lưu JSON. |
| | `/api/backup/restore` | `POST` | 11 bảng + mở rộng | Khôi phục dữ liệu từ bản sao lưu JSON. |
| | `/api/settings/features` | `GET`, `PUT` | `app_settings` (`system_features_config`) | Bật/tắt cờ tính năng hệ thống (KDS, phiên đơn thiết bị...). |
| | `/api/print/dispatch` | `POST` | — | Cầu nối in nhiệt / tem nhãn LAN. |
| | `/api/image-proxy` | `GET` | Cloudinary CDN | Proxy tải ảnh sản phẩm khi in/xuất. |
| | `/api/support/classify`, `/api/support/feedback` | `POST` | `support_feedbacks` | Phân loại và gửi phản hồi lỗi QA nội bộ. |

### 1.2. Next.js Pages Router (`src/pages/api/` — 5 route files)
- `src/pages/api/kitchen/orders.ts`, `new-order.ts`, `update-order.ts`, `clear-stale.ts`: Điều phối danh sách đơn pha chế KDS và chuyển trạng thái bếp (`queued` → `preparing` → `ready` → `served`).
- `src/pages/api/payment/sepay-webhook.ts`: Webhook nhận biến động chuyển khoản ngân hàng SePay, tách mã hóa đơn / mã bàn (`extractPaymentKeywords`) để đối soát tự động (có unit test `tests/unit/sepay-webhook.test.ts`).

---

## 2. Hàm RPC PostgreSQL & Các Bảng CSDL thật

### 2.1. Hàm RPC trong `supabase/migrations/`
1. `pos_pay_order(payload jsonb)` (`202610180004_pos_core_rpc.sql`): Khóa bàn `FOR UPDATE`, kiểm tra `idempotency_key`, ghi `HOADON` + `HOADONDETAIL`, trả `DSBAN` về `'Trống'`, xóa `pos_cart_drafts`, cập nhật `pos_orders.payment_status = 'paid'`.
2. `pos_transfer_table_cart(p_source_table_id, p_target_table_id, p_staff_id)` (`202610180004_pos_core_rpc.sql`): Khóa 2 bàn trên `DSBAN` và `pos_cart_drafts` theo thứ tự `ORDER BY` tăng dần chống Deadlock, chuyển hoặc gộp giỏ JSONB và tăng `version`, đổi trạng thái `DSBAN`, chuyển `pos_orders` chưa thanh toán sang bàn đích.
3. `expire_stale_qr_orders()` (`202610180005_qr_order_lifecycle.sql`): Đánh dấu hết hạn đơn QR quá 15 phút (`expired`).

### 2.2. Các bảng CSDL (15 bảng trong báo cáo + `support_feedbacks`)
- **Nhóm Danh mục & Kho:** `DMHH`, `CAUHINH`, `NGUYENLIEU`, `NHAPXUATKHO`, `KIEMKEKHO`, `NHACUNGCAP`
- **Nhóm Bán hàng & Bàn:** `DSBAN`, `KHACHHANG`, `HOADON`, `HOADONDETAIL`, `pos_orders`, `pos_cart_drafts`
- **Nhóm Nhân sự, Hệ thống & AI:** `DSNV`, `ai_audit_logs`, `app_settings` *(ngoài ra migration 01/12 thêm `support_feedbacks`)*

### 2.3. Chuỗi trạng thái chuẩn trong mã nguồn
- `pos_orders.order_status`: `awaiting_confirmation`, `accepted`, `rejected`, `completed`, `cancelled`, `expired`, `cancelled_by_customer`
- `pos_orders.kitchen_status`: `queued`, `preparing`, `ready`, `served`
- `pos_orders.payment_status`: `unpaid`, `paid`
- `session.status`: `active`, `logged_out`, `revoked_by_new_login`, `revoked_by_admin`
- `ai_audit_logs.status`: `previewed`, `confirmed`, `rejected`, `blocked`
- `ai_audit_logs.source`: `rule`, `llm`, `fallback` *(xác minh thêm theo `schema.ts` khi vẽ UC-03)*

---

## 3. Kết quả kiểm chứng toàn bộ các mục `[XÁC MINH]` trong Kế hoạch

| Mã / Mục | Câu hỏi `[XÁC MINH]` | Kết quả thực tế từ mã nguồn | Khuyến nghị cho hình/bảng |
| :--- | :--- | :--- | :--- |
| **UC-06** | Trang đích sau khi đăng nhập từng vai trò là gì? | `src/app/login.tsx`: điều hướng về `returnUrl` trên query hoặc mặc định `/dashboard` (`config.ROUTES.DASHBOARD`). Không tự chia trang đích riêng cho Thu ngân/Bếp ngay tại bước login. | Trong đặc tả/hoạt động UC-06 ghi rõ điều hướng về `returnUrl` hoặc `/dashboard`, tránh vẽ 3 nhánh trang đích khác nhau không có trong code. |
| **UC-06** | Truy cập trang trái vai trò trả 401/403 hay redirect? | `src/middleware.ts` chỉ kiểm tra có cookie `authToken` (chưa kiểm tra vai trò ở middleware). Phân quyền chi tiết theo vai trò (`Phân quyền`) thực hiện tại các trang UI (`dashboard/layout.tsx`, `tables/page.tsx`, `nhanvien/page.tsx`) bằng thông báo lỗi; còn ở API (`/api/ai/settings`, `/api/ai/audit`) trả HTTP `403`. | Nêu trung thực cơ chế 2 lớp: Middleware kiểm phiên cookie (redirect `/login` khi thiếu `authToken`), trang UI & API bảo vệ vai trò (`403` với API AI). |
| **UC-06 / 7.1** | Admin có làm được mọi việc của Thu ngân không? | Theo `src/lib/navigation.ts`: Admin có quyền truy cập toàn bộ các trang của Thu ngân (`/pos`, `/orders`, `/tables`, `/khachhang`, `/dashboard`). Pha chế (`/kitchen`) là vai trò chuyên biệt. | Hợp lệ để vẽ generalization `Quản trị viên --|> Thu ngân / Nhân viên POS` trên sơ đồ tổng quát (kèm chú thích phạm vi). |
| **UC-07** | Thu ngân có xem được Tồn kho không? | Theo `src/lib/navigation.ts` dòng 277–349: `Quản lý kho` ghi `roleHint: 'Quản lý, Admin, Thủ kho'`; Thu ngân không quản lý kho. | Tác nhân của UC-07 giữ duy nhất `Quản trị viên`. |
| **UC-07** | Có cảnh báo tồn kho dưới mức tối thiểu không? Có trừ kho tự động theo BOM khi bán không? | Bảng `NGUYENLIEU` có cột `'Số lượng cảnh báo'`; `useStocktake.ts` có cảnh báo kiểm kê quá hạn (>30 ngày) và chênh lệch. Khi thanh toán `POST /api/pos/checkout`, hệ thống **CÓ** chạy *Non-Blocking Soft ERP Audit* kiểm tra `CAUHINH` (BOM) và trừ `NGUYENLIEU['Số lượng tồn']`. Tuy nhiên, lập phiếu ở `inventory/transactions` gọi `/api/db` từng bảng (chưa đóng gói thành 1 SQL transaction chung giữa `NHAPXUATKHO` và `NGUYENLIEU`). | Đưa kiểm tra trừ kho BOM vào UC-02 như ghi chú mở rộng; trong UC-07 tuần tự ghi đúng gọi `/api/db` cập nhật `NHAPXUATKHO` và `NGUYENLIEU` (không bịa SQL transaction không có). |
| **UC-08** | Có thêm bàn hàng loạt & kiểm tra xóa bàn đang có đơn không? | Có component `BulkAddTablesDialog` (`phase-12-bulk-tables-and-area.test.ts`). Trong `tables/page.tsx` + `useTables.ts`, `handleDelete` kiểm tra quyền Admin/Quản lý rồi gọi `deleteTable(IDBAN)` và dọn `pos_cart_drafts`, **chưa có câu lệnh chặn xóa khi bàn đang có đơn ở tầng API**. | Vẽ `UC-08.3 Thêm bàn hàng loạt`; ghi hạn chế chưa chặn xóa bàn đang có đơn ở API vào mục 5.2 (không vẽ ngoại lệ chặn không tồn tại). |
| **UC-08 / 04A** | Khi khách quét mã QR hết hạn hoặc sai chữ ký, hành vi thật là gì? | `src/lib/qr/token.ts` có `verifyTableQrToken` (hết hạn 24h) và `checkOrderRateLimit` (5 đơn/phút/IP+bàn → trả HTTP **`429`**). Tuy nhiên trong `src/app/api/orders/route.ts` dòng 102–110, nếu `verifyTableQrToken` trả `valid=false`, API chỉ ghi `console.warn` kiểu *Self-Healing* để không chặn khách đặt món khi bàn đã hợp lệ và qua Rate Limit. | Trong UC-04A & UC-08: nhấn mạnh **Rate Limit 429** và xác thực bàn `DSBAN` (`400` khi ngừng phục vụ); với QR token ghi đúng thực tế mã nguồn (cơ chế kiểm tra HMAC 24h + fallback Self-Healing hoặc đề xuất bật chế độ chặn cứng trong mục 5.2). |
| **UC-09** | Tên route chuyển bàn & cơ chế 409? | Tên route thật là `POST /api/pos/transfer-table`, gọi RPC `pos_transfer_table_cart`. Cần lưu ý: HTTP **`409`** xảy ra khi chỉnh sửa/lưu giỏ hàng trên `PUT /api/pos/cart-draft` (lệch `version` OCC) hoặc duyệt đúp đơn trên `/api/pos/orders/decision`, còn `transfer-table` tự tuần tự hóa bằng khóa `ORDER BY IDBAN FOR UPDATE` và gộp giỏ nếu bàn đích đang có giỏ. | Trong UC-09, tách rõ: `POST /api/pos/transfer-table` khóa tuần tự chống Deadlock; còn thông báo `409 Conflict` đến từ đồng bộ giỏ hàng `pos_cart_drafts` trước/sau thao tác. |
| **UC-10** | Thu ngân có xem báo cáo không? Báo cáo & Dự báo tính ở đâu, xử lý kỳ trống / kỳ trước = 0 thế nào? | `navigation.ts` dòng 361–464: Toàn bộ báo cáo và dự báo đều chỉ dành cho `Admin, Quản lý` (Thu ngân không xem). Hàm tính tổng hợp (`useReportData.ts`) và dự báo (`useForecast.ts`, thuật toán `moving_average`) tải dữ liệu `HOADON`, `HOADONDETAIL`, `NGUYENLIEU`, `NHAPXUATKHO` qua `/api/db` rồi tính toán **ở phía client**; có `ExportDropdownButton`. | Tác nhân UC-10 là `Quản trị viên`. Biểu đồ tuần tự thể hiện rõ tải dữ liệu từ `/api/db` về client tổng hợp và hiển thị biểu đồ Chart.js. |
| **UC-12** | `/api/auth/create-user` có kiểm tra Admin, rollback khi `DSNV` lỗi, vô hiệu hóa/xóa/đặt lại mật khẩu không? | (1) Route `/api/auth/create-user` **chưa kiểm tra quyền Admin ở backend** (chỉ kiểm tra ở UI `nhanvien/page.tsx`); (2) Khi upsert `DSNV` thất bại sau khi đã tạo Supabase Auth user, route **trả lỗi `500` và không tự rollback xóa Auth user**, nhưng lần gửi lại tiếp theo có cơ chế tự phát hiện `email_exists` để `updateUserById` đồng bộ lại; (3) Hệ thống hỗ trợ **xóa nhân viên** (`deleteNhanVien`, UI chặn xóa Admin), **đổi/quên mật khẩu** (`/api/auth/change-password`, `/api/auth/forgot-password`), và **thu hồi phiên** (`DELETE /api/auth/session`). | Vẽ đúng các chức năng có thật (Xem, Tạo, Sửa thông tin/vai trò, Xóa nhân viên, Thu hồi phiên, Đặt lại/đổi mật khẩu); không vẽ "Vô hiệu hóa tài khoản (is_active)" hay "Admin-check 403 trên API create-user" vì chưa có (đưa vào mục 5.2). |
| **Mục 8.4** | Mâu thuẫn SePay/PayOS trong báo cáo cũ | Mã nguồn **thực sự có** `src/pages/api/payment/sepay-webhook.ts` và test `tests/unit/sepay-webhook.test.ts` (đối soát tự động chuyển khoản khớp mã hóa đơn/bàn). | Bổ sung giải thích rõ trong UC-02 / mục 4.3: quầy POS sinh mã VietQR động trực tiếp để thu ngân xác nhận ngay, đồng thời hệ thống có sẵn endpoint webhook SePay hỗ trợ tự động khớp giao dịch ngân hàng. |

---

## 4. Tổng hợp 4 yêu cầu bổ sung của người dùng (đối chiếu 100% mã nguồn thật)

### 4.1. Đếm chính xác số lượng API Routes (thay thế con số "26" cũ)
Tổng cộng trong kho mã nguồn có **38 tệp route** (`33` ở App Router `src/app/api/**` + `5` ở Pages Router `src/pages/api/**`), trong đó có **37 endpoint hoạt động** và **1 stub phản hồi `410 Gone`**:

| Nhóm | Route cụ thể | Tổng tệp | Hoạt động | Stub / Webhook |
| :--- | :--- | :---: | :---: | :--- |
| 1. AI Agent, FAQ & RAG (`app/api/ai/*`) | `chat`, `customer-chat`, `audit`, `settings`, `faq`, `rag`, `inventory-helper`, `product-creator` | 8 | 8 | — |
| 2. Xác thực & Nhân sự (`app/api/auth/*`) | `session`, `create-user`, `change-password`, `forgot-password`, `register` | 5 | 5 | — |
| 3. Lõi bán hàng POS (`app/api/pos/*`) | `cart-draft`, `checkout`, `transfer-table`, `orders`, `orders/decision` | 5 | 5 | — |
| 4. Đặt món QR (`app/api/orders*` & `customer-order/*`) | `orders`, `orders/cancel`, `customer-order/validate-table`, `customer-order/table-cart`, `customer-order/service-call`, `customer-order` *(stub)* | 6 | 5 | `1` stub HTTP `410` (`/api/customer-order`, chuyển khách sang `POST /api/orders`) |
| 5. CSDL, Cấu hình, Sao lưu, In & Hỗ trợ | `/api/db`, `/api/db/manage`, `/api/backup/export`, `/api/backup/restore`, `/api/settings/features`, `/api/print/dispatch`, `/api/image-proxy`, `/api/support/classify`, `/api/support/feedback` | 9 | 9 | — |
| 6. Bếp KDS & Thanh toán (`src/pages/api/*`) | `kitchen/orders`, `kitchen/new-order`, `kitchen/update-order`, `kitchen/clear-stale`, `payment/sepay-webhook` | 5 | 5 | `sepay-webhook` là Pages API webhook (`POST`) |
| **Tổng cộng** | | **38** | **37** | **1 stub `410` + 1 Webhook** |

**Các vị trí mang số `"26"` trong báo cáo hiện tại cần sửa thành `37 endpoint hoạt động (trên 38 tệp route, gồm 32 App Router hoạt động + 1 stub 410 và 5 Pages Router)`:**
1. Mục lục (`4.3.1. ... 26 API Routes`)
2. Danh mục bảng biểu (`Bảng 4.14: ... 26 API Routes`)
3. Tiêu đề Mục `4.3.1`
4. Đoạn mở đầu Mục `4.3.1` (`"...26 API nghiệp vụ..."`)
5. Mục `3` liệt kê tầng trong `4.3.1` (`"3. Tầng Logic Nghiệp vụ & API (26 Route Handlers)..."`)
6. Câu dẫn & tiêu đề `Bảng 4.14`
7. Sơ đồ `Hình 4.18` (Thành phần) và `Hình 4.19` (Triển khai)

### 4.2. Sửa nội dung QR Token, `FEATURE_QR_TOKEN` và thay `/api/customer-order` → `POST /api/orders`
- **Cơ chế thật trong `src/app/api/orders/route.ts` & `src/lib/qr/token.ts`:**
  - `/api/customer-order/route.ts` chỉ trả HTTP **`410 Gone`** để tránh client cũ ghi nhầm; toàn bộ đơn QR thật (`source: 'QR_TABLE'`) gửi qua **`POST /api/orders`**.
  - `checkOrderRateLimit` giới hạn cứng **5 đơn/phút/IP+bàn** (vượt trả HTTP **`429`**).
  - Hàm `verifyTableQrToken` (HMAC-SHA256, thời hạn 24 giờ) chỉ kích hoạt khi biến môi trường **`FEATURE_QR_TOKEN === 'true'`**; ngay cả khi bật, nếu `qrToken` trống hoặc cũ/sai chữ ký nhưng bàn hợp lệ trên `DSBAN` và qua Rate Limit thì hệ thống thực thi chế độ **tự phục hồi (Self-Healing)** — ghi `console.warn` chứ không chặn khách đặt món.
- **7 vị trí trong báo cáo hiện tại cần chỉnh lại câu văn cho đúng sự thật:**
  1. `Bảng 2.1` (hàng 1): đổi cụm *"kèm chữ ký HMAC"* → nêu đúng thực tế dùng Rate Limit + tùy chọn ký HMAC-SHA256 qua cờ `FEATURE_QR_TOKEN` kèm tự phục hồi.
  2. `Bảng 2.4` (hàng 1): đổi *"1. QR Web không cài App & Ký HMAC 24h..."* → nêu rõ cơ chế `POST /api/orders`, Rate Limit `429` và cờ `FEATURE_QR_TOKEN`.
  3. Mục `2.4.2` (*Bảo mật hệ thống*): sửa cụm *"chữ ký HMAC-SHA256 thời hạn 24h"* cho khớp cơ chế cờ môi trường & Self-Healing.
  4. `Bảng 4.14` (hàng 4): sửa `/api/customer-order/*` → liệt kê rõ `POST /api/orders`, `/api/orders/cancel`, `/api/customer-order/validate-table`, `table-cart`, `service-call` (ghi chú `/api/customer-order` là stub `410`).
  5. Mục `4.3.4` (*Giai đoạn 1*): nêu rõ gọi `POST /api/orders` và cơ chế `FEATURE_QR_TOKEN`.
  6. Mục `4.4.1` (chú thích `Hình 4.23`): mô tả đúng chức năng sinh/in mã QR gắn định danh bàn và token tùy chọn trên UI.
  7. `Bảng 5.1` (hàng 1): sửa *"ký xác thực HMAC 24h"* cho đồng bộ với code; đồng thời đưa việc chưa bật/chặn cứng 401 token QR hết hạn vào **Mục 5.2 (Hạn chế)**.

### 4.3. Cơ chế SePay Webhook thật trong báo cáo (`src/pages/api/payment/sepay-webhook.ts`)
- **Luồng hoạt động:** Chỉ chấp nhận `POST` (trả `405` cho phương thức khác) → kiểm tra `SEPAY_API_KEY` qua header `Authorization` (trả `401` nếu sai) → kiểm tra `processedTransactionIds` trong bộ nhớ đệm chống lặp (*Idempotency Guard*, trả `200 isDuplicate: true`) → bỏ qua giao dịch tiền ra (`transferType !== 'in'`) → dùng `extractPaymentKeywords(content)` tách mã hóa đơn (`HD...` / `INV...`) và mã bàn (`BAN01..99`) → nếu thấy hóa đơn chưa `'Đã thanh toán'` thì cập nhật `HOADON` (`'Loại thanh toán': 'Chuyển khoản SePay'`), trả `DSBAN` về `'Trống'`, xóa `pos_cart_drafts`, cập nhật `pos_orders` (`payment_status='paid'`, `order_status='completed'`, `kitchen_status='served'`) → phát Realtime Broadcast `sepay_payment_received` trên kênh `pos-all-cart-drafts-global`.
- **Sửa trong báo cáo:** Cập nhật UC-02 / mục 4.3 giải thích song hành hai cơ chế đối soát chuyển khoản (thu ngân sinh VietQR động xác nhận trực tiếp tại quầy + webhook SePay `POST /api/payment/sepay-webhook` tự động khớp giao dịch); ở **Tài liệu tham khảo `[9]`**, bỏ chữ *"PayOS"* vì mã nguồn chỉ tích hợp **SePay** (có unit test `tests/unit/sepay-webhook.test.ts`).

### 4.4. Trạng thái `/api/auth/create-user` (UC-12)
- Đã bổ sung kiểm tra phiên (`getAuthenticatedStaff` → `401`) và kiểm tra vai trò Quản trị viên / Quản lý (`getStaffRole` → `403`) ở đầu hàm `POST` trong `src/app/api/auth/create-user/route.ts` (đồng bộ với cơ chế bảo mật của `/api/db`).
- Lưu ý: Khi upsert `DSNV` lỗi sau khi đã tạo Auth user, hệ thống vẫn dùng cơ chế đồng bộ lại (`email_exists` → `updateUserById`) ở lần gửi kế tiếp thay vì rollback ngay; điểm này giữ nguyên ghi chú trong mục 5.2.

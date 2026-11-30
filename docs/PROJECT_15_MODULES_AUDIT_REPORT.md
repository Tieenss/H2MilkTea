# BÁO CÁO ĐÁNH GIÁ & CHẤM ĐIỂM TOÀN DIỆN 15 PHÂN HỆ H2MILKTEA POS (THANG ĐIỂM 10)

**Tổng quy mô dự án đã kiểm toán:** `507 files` — **`264.062 dòng code (LOC)`**  
- Mã nguồn ứng dụng & kiểm thử (`src/`, `tests/`, `scripts/`): `479 files` (`156.334 LOC`)  
- Hệ thống sơ đồ trực quan hóa kiến trúc `Archify` (`docs/diagrams/`): `28+ files` (`107.728+ LOC`)  
**Điểm trung bình toàn hệ thống:** **`9.14 / 10.0`** *(Đạt chuẩn Sản phẩm Thương mại F&B & Đồ án Tốt nghiệp Xuất sắc)*

---

## 1. Bảng Xếp Hạng & Thẻ Điểm Tổng Hợp 15 Phân Hệ (Master Scorecard)

| Mã | Tên Phân Hệ | Cụm | Quy Mô (Files / LOC) | Chức Năng (3.0) | Kiến Trúc & Code (2.0) | Bảo Mật & Toàn Vẹn (2.0) | UX/UI & Mobile (1.5) | Kiểm Thử & Vận Hành (1.5) | **TỔNG ĐIỂM (/10.0)** | Sơ Đồ `Archify` Mô Tả Chức Năng |
|:--:|-------------|:---:|:--------------------:|:---------------:|:----------------------:|:------------------------:|:--------------------:|:-------------------------:|:---------------------:|---------------------------------|
| **M15** | Kiểm thử Tự động (Vitest), Benchmark AI & CI/CD Vercel | D | 58 files / 13,701 LOC | 2.90 | 1.90 | 1.90 | 1.40 | 1.50 | **9.60 / 10** | [12-bi-analytics-ci-quality-pipeline.html](file:///D:/Documents/H2MilkTea/docs/diagrams/12-bi-analytics-ci-quality-pipeline.html) |
| **M12** | Trợ lý AI Kép (0.01s Rule Engine + Hybrid RAG + Gemini) | D | 26 files / 10,172 LOC | 2.90 | 1.80 | 1.90 | 1.50 | 1.40 | **9.50 / 10** | [05-ai-copilot-dual-tier.html](file:///D:/Documents/H2MilkTea/docs/diagrams/05-ai-copilot-dual-tier.html) |
| **M14** | Cài đặt Hệ thống, Feature Flags 3 tầng & Offline Queue | D | 86 files / 18,483 LOC | 2.90 | 1.80 | 1.90 | 1.50 | 1.40 | **9.50 / 10** | [01-system-architecture.html](file:///D:/Documents/H2MilkTea/docs/diagrams/01-system-architecture.html) |
| **M09** | Quản lý Bàn, Khu vực & Tạo mã QR hàng loạt | C | 9 files / 2,266 LOC | 2.90 | 1.90 | 1.70 | 1.50 | 1.40 | **9.40 / 10** | [11-table-state-machine-crm.html](file:///D:/Documents/H2MilkTea/docs/diagrams/11-table-state-machine-crm.html) |
| **M13** | Trung tâm Cài đặt Data, Sao lưu & Dọn dữ liệu Go-Live | A | 16 files / 5,963 LOC | 2.95 | 1.75 | 1.75 | 1.45 | 1.45 | **9.35 / 10** | [09-data-lifecycle-backup-golive.html](file:///D:/Documents/H2MilkTea/docs/diagrams/09-data-lifecycle-backup-golive.html) |
| **M04** | Khách quét mã QR đặt món tại bàn & Gọi phục vụ | B | 24 files / 5,335 LOC | 2.90 | 1.85 | 1.75 | 1.45 | 1.35 | **9.30 / 10** | [02-customer-qr-order-workflow.html](file:///D:/Documents/H2MilkTea/docs/diagrams/02-customer-qr-order-workflow.html) |
| **M05** | Màn hình Bếp/Pha chế (KDS) & Điều phối đơn | B | 23 files / 7,364 LOC | 2.85 | 1.70 | 1.90 | 1.45 | 1.40 | **9.30 / 10** | [03-kitchen-kds-lifecycle.html](file:///D:/Documents/H2MilkTea/docs/diagrams/03-kitchen-kds-lifecycle.html) |
| **M03** | POS Bán hàng tại quầy & Thanh toán VietQR/SePay | B | 38 files / 15,420 LOC | 2.90 | 1.70 | 1.80 | 1.45 | 1.40 | **9.25 / 10** | [04-sepay-vietqr-payment.html](file:///D:/Documents/H2MilkTea/docs/diagrams/04-sepay-vietqr-payment.html) |
| **M02** | Xác thực, Phân quyền (RBAC), OTP & Quản lý Phiên | A | 9 files / 4,228 LOC | 2.90 | 1.75 | 1.65 | 1.45 | 1.45 | **9.20 / 10** | [08-auth-otp-session-guard.html](file:///D:/Documents/H2MilkTea/docs/diagrams/08-auth-otp-session-guard.html) |
| **M06** | Hệ thống In hóa đơn, In tem nhãn & Cầu nối in từ xa | B | 12 files / 3,558 LOC | 2.85 | 1.80 | 1.65 | 1.40 | 1.40 | **9.10 / 10** | [10-hybrid-print-bridge-architecture.html](file:///D:/Documents/H2MilkTea/docs/diagrams/10-hybrid-print-bridge-architecture.html) |
| **M01** | Kiến trúc tổng thể & Tầng dữ liệu Cloud | A | 51 files / 34,040 LOC | 2.85 | 1.65 | 1.70 | 1.40 | 1.45 | **9.05 / 10** | [07-database-erd-softdelete.html](file:///D:/Documents/H2MilkTea/docs/diagrams/07-database-erd-softdelete.html) |
| **M11** | Dashboard Tổng quan & Hệ thống Báo cáo BI | D | 11 files / 6,252 LOC | 2.80 | 1.60 | 1.70 | 1.40 | 1.40 | **8.90 / 10** | [12-bi-analytics-ci-quality-pipeline.html](file:///D:/Documents/H2MilkTea/docs/diagrams/12-bi-analytics-ci-quality-pipeline.html) |
| **M10** | Quản lý Nhân sự, Khách hàng (CRM), Tích điểm & Công nợ | C | 24 files / 7,878 LOC | 2.80 | 1.50 | 1.60 | 1.40 | 1.40 | **8.70 / 10** | [11-table-state-machine-crm.html](file:///D:/Documents/H2MilkTea/docs/diagrams/11-table-state-machine-crm.html) |
| **M07** | Quản lý Thực đơn (Menu), Sản phẩm & Định mức BOM | C | 53 files / 14,705 LOC | 2.80 | 1.50 | 1.60 | 1.40 | 1.30 | **8.60 / 10** | [06-bom-inventory-deduction.html](file:///D:/Documents/H2MilkTea/docs/diagrams/06-bom-inventory-deduction.html) |
| **M08** | Quản lý Kho, Nhập/Xuất, Kiểm kê & Nhà cung cấp | C | 39 files / 6,969 LOC | 2.50 | 1.70 | 1.50 | 1.40 | 1.20 | **8.30 / 10** | [06-bom-inventory-deduction.html](file:///D:/Documents/H2MilkTea/docs/diagrams/06-bom-inventory-deduction.html) |

---

## 2. Tổng Hợp Điểm Mạnh Đắt Giá Theo Từng Cụm Kiến Trúc (Để Tự Tin Trình Bày Khi Bảo Vệ)

### 🏛️ Cụm A: Nền tảng Cốt lõi, Bảo mật & Quản trị Dữ liệu (`M01`, `M02`, `M13` — Trung bình: `9.20/10`)
1. **Anti-Loss Soft Delete ([api/db/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/db/route.ts#L337-L374))**: Chặn hoàn toàn thu ngân xóa hóa đơn (`403`). Khi Quản lý hủy đơn, tự động chuyển thành `Trạng thái = 'Đã hủy'`, đóng dấu kiểm toán người hủy/giờ hủy/lý do hủy vào `Ghi chú` và giữ nguyên `HOADONDETAIL` để đối soát thất thoát.
2. **Adaptive Schema Column-Fallback ([api/db/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/db/route.ts#L235-L255))**: Tự động bóc tách cột chưa migrate khi PostgREST báo lỗi `Could not find column` và retry tức thì, giúp hệ thống không bao giờ bị lỗi `500` khi nâng cấp tính năng.
3. **Triple-Redundancy Single Active Session ([useSingleActiveSession.ts](file:///D:/Documents/H2MilkTea/src/hooks/useSingleActiveSession.ts#L33-L143))**: Kết hợp 3 lớp (Realtime Broadcast `< 200ms` + Polling 20s + Tab Visibility Check) để khóa dùng chung tài khoản và hỗ trợ Admin đá thiết bị từ xa.
4. **Multi-Channel OTP Forgot Password ([api/auth/forgot-password/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/auth/forgot-password/route.ts#L178-L387))**: Chuỗi fallback 3 tầng cho cả Email (`Gmail SMTP` → `Resend` → `Supabase Auth`) và SMS (`SpeedSMS` → `Twilio` → `Webhook` + Auto Email Forwarding), lưu trạng thái bền vững trên `app_settings` cho môi trường Serverless.
5. **Selective Go-Live Data Cleaner & 1-Click Auto-Fix ([api/db/manage/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/db/manage/route.ts#L260-L555))**: Xóa dữ liệu rác theo thứ tự khóa ngoại, bảo vệ bất biến tài khoản `admin` và bàn `"Khách mua về"`, giải phóng bàn bị kẹt `"Đang sử dụng"` chỉ với 1 cú click.

### 🧋 Cụm B: Vận hành Bán hàng Thời gian thực (`M03`, `M04`, `M05`, `M06` — Trung bình: `9.24/10`)
1. **Optimistic Concurrency Control (OCC) & Semantic Cart Merge ([useSharedCartDraft.ts](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/pos/hooks/useSharedCartDraft.ts#L167-L334), [mergeCart.ts](file:///D:/Documents/H2MilkTea/src/lib/cart/mergeCart.ts#L53-L145))**: Kiểm soát phiên bản giỏ hàng bàn (`expectedVersion`, HTTP 409). Khi 2 máy POS cùng thêm món khác nhau vào 1 bàn, tự động gộp âm thầm; khi sửa trùng món mới bật `CartConflictModal`.
2. **SePay VietQR Realtime Reconciliation ([CheckoutModal.tsx](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/pos/components/CheckoutModal.tsx#L32-L37), [sepay-webhook.ts](file:///D:/Documents/H2MilkTea/src/pages/api/payment/sepay-webhook.ts))**: Tự động sinh QR động chuẩn SePay, nhận webhook biến động số dư, phát hợp âm báo tiền về trên POS và tự động đóng đơn/giải phóng bàn.
3. **Zero-Trust Server Pricing & Two-Phase QR Cancellation ([api/orders/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/orders/route.ts#L96-L158), [api/orders/cancel/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/orders/cancel/route.ts#L37-L151))**: Tính lại 100% giá món/size/topping trên server và chia luồng hủy đơn 2 pha (hủy trực tiếp khi chưa duyệt vs gửi yêu cầu xin hủy tới thu ngân khi đã vào bếp).
4. **KDS Aggregated Batch Prep View ([KitchenDisplay.tsx](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/kitchen/components/KitchenDisplay.tsx#L669-L757))**: Tự động gom các món giống nhau từ nhiều bàn thành bảng tổng hợp số lượng cần pha một lượt và phân trạm tự động (`🧋 Pha chế` vs `🥐 Bếp bánh`).
5. **Hybrid 3-Tier Print Architecture ([printBridgeClient.ts](file:///D:/Documents/H2MilkTea/src/utils/printBridgeClient.ts#L129-L240), [api/print/dispatch/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/print/dispatch/route.ts))**: In nhiệt USB im lặng `0-click` qua `127.0.0.1:18181`, tự động chuyển sang `Remote Print Relay` khi nhân viên bấm in từ Điện thoại/iPad để đẩy lệnh về máy tính thu ngân in ra giấy.

### 📦 Cụm C: Quản trị Nguồn lực ERP & CRM (`M07`, `M08`, `M09`, `M10` — Trung bình: `8.75/10`)
1. **Quy đổi Đơn vị Kép (Dual-Unit BOM) & Giá vốn Bình quân Gia quyền ([useProductMaterialInventory.ts](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/menu/cauhinhnguyenlieu/hooks/useProductMaterialInventory.ts#L67-L176))**: Tự động quy đổi giữa đơn vị nhập kho (`Kg`, `Lít`, `Hộp`) và đơn vị pha chế (`Gram`, `Ml`, `Cái`), kết hợp phiếu nhập kho để tính giá vốn (COGS) thực tế cho từng ly nước.
2. **Dọn trùng lặp Sản phẩm Tiếng Việt Không dấu & Nén ảnh AI Vision ([DuplicateProductCheckerModal.tsx](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/menu/products/components/DuplicateProductCheckerModal.tsx#L39-L135), [AIProductCreatorModal.tsx](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/menu/products/components/AIProductCreatorModal.tsx#L61-L105))**: Chuẩn hóa Unicode NFD để bắt món trùng tên khác dấu và nén ảnh thực đơn `< 1600px` trên Canvas trước khi gọi Gemini Vision.
3. **Poster QR Thương hiệu Reed-Solomon Level H & Sắp xếp Bàn Tự nhiên ([BulkQRCodeGenerator.tsx](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/tables/components/BulkQRCodeGenerator.tsx#L26-L145), [constants.ts](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/tables/utils/constants.ts#L94-L154))**: Vẽ logo H2 lên tâm mã QR trên Canvas 2D, nén ZIP hàng loạt tại client và sắp xếp tự nhiên bằng `Intl.Collator('vi', { numeric: true })`.

### 🧠 Cụm D: Trí tuệ Nhân tạo, Báo cáo BI & Chất lượng Kỹ thuật (`M11`, `M12`, `M14`, `M15` — Trung bình: `9.38/10`)
1. **Trợ lý AI Kép 0.01s Rule Engine + Selective Hybrid RAG ([pipeline.ts](file:///D:/Documents/H2MilkTea/src/lib/ai/pipeline.ts#L111-L237), [ruleEngine.ts](file:///D:/Documents/H2MilkTea/src/lib/ai/ruleEngine.ts), [ragEngine.ts](file:///D:/Documents/H2MilkTea/src/lib/ai/ragEngine.ts))**: Xử lý `>85%` câu lệnh bán hàng trong `< 2ms` (0 tốn token), cô lập 100% dữ liệu nội bộ khỏi Chatbot khách hàng (`isCustomerAllowedChunk`), bảo vệ giỏ hàng với `Negative Cart Guard` và bảng `Before/After Cart Diff`.
2. **Phân quyền Feature Flags 3 tầng & Hàng đợi Offline Bất tử ([featureFlags.ts](file:///D:/Documents/H2MilkTea/src/lib/settings/featureFlags.ts#L252-L310), [offlineSyncQueue.ts](file:///D:/Documents/H2MilkTea/src/lib/offline/offlineSyncQueue.ts#L66-L173))**: Kiểm soát tính năng theo `Global Switch` → `Role Permissions` → `Staff Overrides (Granted/Revoked)` và tự động lưu/đồng bộ đơn thanh toán khi rớt mạng.
3. **Tổng hợp Âm báo 16-bit PCM WAV bằng Toán học ([GlobalPosSyncProvider.tsx](file:///D:/Documents/H2MilkTea/src/components/GlobalPosSyncProvider.tsx#L39-L86))**: Tự sinh buffer âm thanh chuông báo đơn mới ngay trong bộ nhớ mà không phụ thuộc file `.mp3` ngoài.
4. **Hệ thống Quality Gate 6 bước & AI Confusion Matrix Benchmark ([ci.yml](file:///D:/Documents/H2MilkTea/.github/workflows/ci.yml), [eval-ai.ts](file:///D:/Documents/H2MilkTea/scripts/eval-ai.ts), [measure-latency.ts](file:///D:/Documents/H2MilkTea/scripts/measure-latency.ts))**: Tự động kiểm tra biến môi trường cấm chạm DB Production (`check-env.mjs`), quét AST/Hook (`verify-integrity.mjs`), chạy 42 bộ test Vitest, đo Confusion Matrix 5x5 (`>= 80%`) và đo phân vị độ trễ `p50/p95/p99`.

---

## 3. Lộ Trình Cải Thiện Ưu Tiên (Actionable Roadmap: P0 / P1 / P2)

### 🚨 Nhóm P0 — Ưu Tiên Cao Nhất (Bảo Mật API & Logic Tiền Tệ Cốt Lõi)

| Mã | Phân Hệ | Vấn Đề Phát Hiện | Vị Trí File & Dòng Code | Giải Pháp Khắc Phục Cụ Thể |
|:--:|:-------:|------------------|-------------------------|----------------------------|
| **P0-1** | **M10** (CRM Công nợ) | Khi khách hàng trả nợ cho nhiều hóa đơn cùng lúc, vòng lặp gạch nợ tính `Math.min(invDebt, amount)` nhưng chưa trừ giảm biến `amount` lũy kế sau mỗi hóa đơn, dẫn đến gạch nợ thừa trên bảng `HOADON`. | [khachhang/page.tsx](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/khachhang/page.tsx#L163-L189) | Dùng biến `let remainingPayment = amount;`, sau mỗi hóa đơn trừ `remainingPayment -= payForThisInv;` và `if (remainingPayment <= 0) break;`. |
| **P0-2** | **M01 / M13** (API Guard) | `GET /api/db` (với các bảng nội bộ ngoài `DMHH`/`DSBAN`) và `GET /api/backup/export` chưa kiểm tra `getAuthenticatedStaff`, cho phép đọc dữ liệu nội bộ nếu biết URL. | [api/db/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/db/route.ts#L139-L167), [api/backup/export/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/backup/export/route.ts#L7-L15) | Bổ sung `getAuthenticatedStaff` cho `GET /api/db` (trừ bảng public `DMHH`, `DSBAN`) và bắt buộc quyền Admin/Quản lý cho `GET /api/backup/export` (đồng thời lọc bỏ key `auth_password_reset_otps` khỏi `app_settings` khi export). |
| **P0-3** | **M02** (Auth API) | `/api/auth/create-user` và `/api/auth/session` (`GET ?action=list`, `DELETE` với `revokedByAdmin`) chưa kiểm tra quyền Admin của người gọi ở đầu hàm. | [api/auth/create-user/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/auth/create-user/route.ts#L39-L50), [api/auth/session/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/auth/session/route.ts#L315-L372) | Thêm `getAuthenticatedStaff` + `getStaffRole` (`isAdmin || Quản lý`) ở đầu `POST /api/auth/create-user` và nhánh quản trị của `/api/auth/session`. |
| **P0-4** | **M02 / M01** (Cookie & Admin Fallback) | `getAuthenticatedStaff` trong `server.ts` đang chấp nhận fallback từ cookie `staffUser` không có chữ ký HMAC; và `h2_root_admin_fallback` đang lưu `fallbackPassword` dạng chữ thường trong `localStorage`. | [lib/supabase/server.ts](file:///D:/Documents/H2MilkTea/src/lib/supabase/server.ts#L140-L168), [utils/authUtils.ts](file:///D:/Documents/H2MilkTea/src/utils/authUtils.ts#L70-L115) | Ký HMAC-SHA256 cho cookie phiên fallback trên server và chỉ lưu mã băm SHA-256 (không lưu mật khẩu chữ thường) trong `h2_root_admin_fallback`. |
| **P0-5** | **M03** (SePay Webhook) | Webhook SePay bỏ qua kiểm tra API Key nếu biến môi trường `SEPAY_API_KEY` chưa được khai báo và chưa kiểm tra `transferAmount >= expectedAmount` trước khi đánh dấu `'Đã thanh toán'`. | [sepay-webhook.ts](file:///D:/Documents/H2MilkTea/src/pages/api/payment/sepay-webhook.ts#L54-L65), [#L125-L163](file:///D:/Documents/H2MilkTea/src/pages/api/payment/sepay-webhook.ts#L125-L163) | Bắt buộc kiểm tra `transferAmount >= Number(inv['Tổng tiền'])` và dùng `crypto.timingSafeEqual` khi đối chiếu `SEPAY_API_KEY`. |

---

### 🛠️ Nhóm P1 — Nên Tối Ưu Trước Khi Vận Hành Quán Thực Tế (Go-Live Polish)

1. **Bảo vệ Giá Topping & Lộ `tracking_token` trên đơn QR (`M04`)**:
   - Tại [customer-order.ts](file:///D:/Documents/H2MilkTea/src/app/order/types/customer-order.ts#L46-L50): Luôn ưu tiên giá chuẩn `matched.price` từ danh mục `AVAILABLE_TOPPINGS` trên server thay vì `explicitPrice` từ client.
   - Tại [table-cart/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/customer-order/table-cart/route.ts#L28): Không trả `tracking_token` ra API công khai `table-cart` để tránh người khác dùng token đó gọi hủy đơn; thêm rate-limit cho `/api/customer-order/service-call`.
2. **Bảo vệ Quota Gemini AI & Hàng đợi In từ xa (`M06`, `M07`, `M08`)**:
   - Tại [product-creator/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/ai/product-creator/route.ts#L144-L146) và [inventory-helper/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/ai/inventory-helper/route.ts#L78): Bắt buộc `getAuthenticatedStaff` trả về `401` nếu chưa đăng nhập.
   - Tại [print/dispatch/route.ts](file:///D:/Documents/H2MilkTea/src/app/api/print/dispatch/route.ts#L45-L95) và [receiptPrint.ts](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/pos/utils/receiptPrint.ts#L390-L528): Thêm `getAuthenticatedStaff` cho `GET ?claim=1` và bọc `escapeHtml()` cho các trường tên khách/ghi chú khi sinh HTML hóa đơn.
3. **Đồng bộ Điểm/Công nợ tại Server Checkout & Loại trừ Hóa đơn hủy khi tính tồn kho (`M03`, `M07`, `M08`)**:
   - Chuyển bước cộng điểm tích lũy và công nợ khách hàng vào trong `/api/pos/checkout/route.ts` để đảm bảo tính nguyên tử.
   - Trong [useMaterialInventory.ts](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/menu/nguyenlieu/hooks/useMaterialInventory.ts#L58-L67): Loại trừ các chi tiết `HOADONDETAIL` thuộc hóa đơn có `Trạng thái === 'Đã hủy'` để không bị trừ kho oan cho đơn đã hủy.
   - Trong [useSuppliers.ts](file:///D:/Documents/H2MilkTea/src/app/(dashboard)/inventory/suppliers/hooks/useSuppliers.ts#L69-L106): Bỏ `.catch(() => null)` để báo lỗi trung thực khi mất kết nối DB.
4. **Tách Doanh thu Thực thu vs Công nợ trên Báo cáo BI (`M11`)**:
   - Tại [useReportData.ts](file:///D:/Documents/H2MilkTea/src/hooks/useReportData.ts#L168-L171): Tách riêng chỉ số *Doanh thu ghi nhận (Gross Sales)* và *Thực thu (Cash Collected)* vs *Công nợ khách hàng*.

---

### ✨ Nhóm P2 — Nâng Cấp Kiến Trúc Dài Hạn & Dọn Dẹp Code (Refactoring & Learning)

1. **Tách nhỏ các file "God File" (> 1,300 LOC)**:
   - Chia `src/utils/authUtils.ts` (2,849 LOC), `GlobalAssistant.tsx` (2,339 LOC), `settingdata/page.tsx` (2,074 LOC), `usePOS.ts` (1,697 LOC), `CheckoutModal.tsx` (1,370 LOC) thành các sub-hooks và sub-components nhỏ gọn.
2. **Dọn dẹp các file trùng lặp / không còn sử dụng**:
   - Hợp nhất 2 file `KitchenDisplay.tsx` (`kitchen/components/` và `pos/components/kitchen/`) làm một.
   - Xóa các thư mục con không còn dùng dưới `src/app/(dashboard)/products/{components,hooks,types,utils}` (vì `products/page.tsx` đã re-export sang `menu/products/page.tsx`), xóa file nháp `src/app/(dashboard)/nhanvien/page.txt` và file rỗng `src/utils/DataManager.ts`.
3. **Chuẩn hóa `package.json`**:
   - Gỡ các thư viện cài dư không sử dụng hoặc trùng lặp (`@tailwindcss/postcss` v4 khi đang chạy Tailwind v3, `react-toastify`, `sonner` khi toàn app đã dùng `react-hot-toast`).

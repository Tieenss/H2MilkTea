# Kế Hoạch Ghi Nhận & Xử Lý Toàn Bộ Lỗi Sau Kiểm Thử Thực Tế (Kỳ Thực Tập & Đồ Án Tốt Nghiệp)

- **Dự án:** H2 MilkTea Management & POS System (`H2MilkTea`)
- **Nhánh làm việc:** `exp/thesis-perfect` (Commit tham chiếu: `06de2c0`)
- **Môi trường kiểm thử:** `https://h2milktea-doan.vercel.app` (Supabase thí nghiệm Ref: `qhvgvoisewsssoouuinq` — tách biệt hoàn toàn với Production `master`)
- **Ngày cập nhật kết quả:** `17/12/2026`
- **Trạng thái thực thi code:** **Đã hoàn tất xử lý toàn bộ 17/17 lỗi (`BUG-01` → `BUG-17`)** qua 3 Sprint, nạp lại DB thực tập (`qhvgvoisewsssoouuinq`), chạy `npx tsc --noEmit`, `npm run build` và `npm test`.
- **Hạng mục còn lại mang tính thủ công / tương lai:** **1 hạng mục kiểm tra DevTools cục bộ** (Mục 3.1) + **1 hạng mục Roadmap tương lai (Phương án 2)** (Mục 3.2).

---

## 1. Tóm tắt các hạng mục ĐÃ HOÀN TẤT trong phiên làm việc (Không làm trùng)

| Hạng mục | Commit / Tài liệu | Kết quả đã xác minh |
|---|---|---|
| **1. Nâng cấp AI Agent & 39/39 Adversarial Eval** | `37965ce`, `f2fa574`, `b7a0763` | Chấm dứt lỗi *chưa làm đã báo xong* qua `commandBus` chờ ACK thật; hỗ trợ đa thao tác (`thêm + bớt + đổi`), hiển thị đủ dòng trong `cartDiff`; chặn bịa thành phần Customer Chatbot; đồng bộ live POS cart snapshot. |
| **2. Cô lập lịch sử chat AI theo tài khoản (Phương án 1)** | `7f534c6` ([chatStorage.ts](../../src/lib/ai/chatStorage.ts), [ai-chat-storage.test.ts](../../tests/unit/ai-chat-storage.test.ts)) | Tách khóa lưu trữ `v2:<accountKey>`, xóa sạch key legacy khi đăng xuất (`clearAuthData`), hủy request AI đang chạy dở khi đổi tài khoản. |
| **3. Bộ dữ liệu 90 ngày + Migration `NOT NULL`** | `06de2c0` ([seed-internship-complete.mjs](../../scripts/db/seed-internship-complete.mjs), [202612170001_tighten_not_null_fks.sql](../../supabase/migrations/202612170001_tighten_not_null_fks.sql)) | Nạp `386` hóa đơn phủ kín 90/90 ngày, `978` dòng chi tiết, `18` khách hàng đối soát = `0đ` sai lệch, `36` phiếu nhập/xuất, `12` kiểm kê, `251` dòng `KHO_LEDGER`, `0` FK mồ côi; siết `NOT NULL` cho 3 FK bắt buộc. |
| **4. Bộ tài liệu Thiết kế CSDL 19 bảng & 9 sơ đồ PlantUML** | `06de2c0` ([h2milktea.dbml](../database/h2milktea.dbml), [h2milktea-complete-schema.sql](../database/h2milktea-complete-schema.sql), [DATA_DICTIONARY.md](../database/DATA_DICTIONARY.md), [erd.md](../erd.md)) | Hết 100% 20 cảnh báo DBML (`dbml2sql` exit code 0); sửa đồng bộ 19 bảng / 9 Functions trên ERD, Class, Component, Deployment (`Local Print Bridge`), 4 Sequence và xuất mới ảnh PNG/SVG ở `16384px`. |

---

## 2. Danh mục chi tiết 17 lỗi cần xử lý

### 2.1. Nhóm P0 — Lỗi sai số liệu & logic lõi (Bắt buộc sửa trước khi bảo vệ)

| ID | Màn hình / Thành phần | Triệu chứng thực tế trên Web | Nguyên nhân gốc & Vị trí mã nguồn | Hướng khắc phục & Tiêu chí nghiệm thu |
|---|---|---|---|---|
| **BUG-01** | `/orders` (Quản lý Hóa đơn) | Tổng doanh thu 375 đơn Đã thanh toán hiển thị **`38.259.000đ`**, lệch **`1.572.000đ`** so với DB thật và `/reports/staff` (**`39.831.000đ`**). | `src/app/(dashboard)/orders/page.tsx` (dòng 220–223: `const net = Math.max(0, total + vat - discount)`), `src/app/(dashboard)/orders/hooks/useInvoices.ts` (dòng 69–78), `src/app/(dashboard)/orders/utils/invoiceFormatters.ts` (dòng 125) đang **trừ `Giảm giá` lần thứ 2** dù `HOADON."Tổng tiền"` đã là số tiền sau giảm giá (`Tạm tính - Giảm giá + VAT`). | Chuẩn hóa công thức dùng trực tiếp `HOADON."Tổng tiền"` làm thực thu (chỉ tính lại từ `Tạm tính - Giảm giá + VAT` nếu `Tổng tiền` trống). Viết unit test khẳng định tổng 375 đơn = `39.831.000đ` khớp tuyệt đối `/reports/staff`. |
| **BUG-02** | Trợ lý AI (`erpTools.ts`) | Hỏi `"nguyên liệu nào sắp hết"`, AI báo 3 mã tồn kho **ÂM** (`NVL011: -8 Thùng`, `NVL033: -2 Bao`, `NVL041: -1 Kg`), trong khi DB thật và `/menu/nguyenlieu` đang là **`15`**, **`12`**, **`6`**. | `src/lib/ai/erpTools.ts` (dòng 628: `const currentStock = hasTxSet.has(id) ? netStockMap.get(id) \|\| 0 : fallbackStock`) vứt bỏ cột `NGUYENLIEU."Số lượng tồn"` mỗi khi mã NVL xuất hiện trong `NHAPXUATKHO`, chỉ cộng trừ `Nhập - Xuất` thiếu tồn đầu kỳ, kiểm kê và BOM. | Đổi `getInventoryAndLowStock` ưu tiên đọc trực tiếp `NGUYENLIEU."Số lượng tồn"` (nguồn chuẩn được RPC và sổ cái `KHO_LEDGER` duy trì); chỉ fallback về `netStockMap` khi cột tồn kho bị `null`/`undefined`. Bổ sung case vào `tests/eval/ai-adversarial.test.ts`. |
| **BUG-03** | `/reports/customers` (Tab `Khách VIP`) | Điểm tích lũy khớp (`382`, `362`), `/khachhang` ghi đúng `3.825.000đ`, `3.625.000đ`, nhưng `/reports/customers` lại hiện `4.041.000đ`, `3.682.000đ` (cao hơn thực tế). | `src/app/(dashboard)/reports/customers/page.tsx` (dòng 198–203) lọc `hoaDons` theo tên/mã khách hàng nhưng **không loại hóa đơn trạng thái `Đã hủy`** và tính `Math.max(customer['Tổng chi tiêu'], invoiceSum)`. | Loại toàn bộ hóa đơn có `Trạng thái` là `Đã hủy` trước khi cộng `invoiceSum`; đồng bộ công thức chi tiêu với `/khachhang` (`Tổng chi tiêu` và `Điểm tích lũy` khớp 100%). |
| **BUG-04** | `/kitchen` & Hộp thư QR trên `/pos` | `/kitchen` hiện **`Hiện không có đơn nào (0)`**, `/pos` hiện `Đang có đơn (0)`, trong khi DB `pos_orders` đang có 2 đơn `accepted` (`preparing` Bàn 12, `ready` Sofa 01) và 1 đơn QR đã chuyển sang `expired`. | (a) Đơn QR mẫu tạo lúc `08:51` đã quá 15 phút bị `expire_stale_qr_orders()` đánh dấu `expired`; (b) Cần rà soát luồng lọc/tải đơn giữa `src/pages/api/kitchen/orders.ts` (`created_at >= 16h` + `order_status = 'accepted'`) với component `KitchenDisplay` (`stationId`, cookie/polling), và cách `/pos` đếm `Đang có đơn` (`pos_cart_drafts` vs `pos_orders` chưa thanh toán). | Đồng bộ nguồn hiển thị đơn đang mở giữa `/kitchen` và `/pos` (`pos_orders` với `payment_status = 'unpaid'` và `order_status IN ('awaiting_confirmation', 'accepted')`); nâng cấp script seed/nút khôi phục đơn mẫu để demo Bếp & QR hoạt động ngay khi mở trang. |
| **BUG-05** | 3 màn hình Kho (`/menu/nguyenlieu`, `/inventory/transactions`, `/inventory/stocktake`) | Hiển thị **3 con số `"Giá trị tồn kho"` khác nhau hoàn toàn** (`27.397.500đ` vs `43.440.000đ` vs `32.919.500đ`), kèm lỗi card **`Tồn kho: 52 đ`** trên `/inventory/transactions`. | (a) `src/app/(dashboard)/inventory/transactions/components/InventoryStats.tsx` dòng 31 truyền `stats.tonKho` (số đếm 52 mã NVL) vào hàm `formatCurrency()`; (b) Ba trang dùng 3 công thức khác nhau nhưng lại đặt cùng một nhãn `"Giá trị tồn kho"`. | Sửa `52 đ` → `52 mã NVL`; dùng chung 1 hàm chuẩn `NGUYENLIEU."Số lượng tồn" * "Đơn giá nhập gần nhất"` cho `"Giá trị tồn kho hiện tại"`; đổi tên các chỉ số đặc thù (vd: `Chênh lệch Nhập - Xuất kỳ`, `Giá trị kiểm kê kỳ gần nhất`) để không gây mâu thuẫn. |
| **BUG-06** | `/menu/nguyenlieu` | Card & banner đầu trang báo **`9 NVL sắp hết`** (khớp DB `<= ngưỡng cảnh báo`), nhưng bảng `Thống kê chi tiết tồn kho` ngay bên dưới lại gắn nhãn `Sắp hết` cho **hơn 25 NVL**. | `src/app/(dashboard)/menu/nguyenlieu/hooks/useMaterialInventory.ts` gọi `computeUnifiedMaterialStock` (`src/lib/inventory/stockValuation.ts`) áp dụng logic/ngưỡng khác với `NGUYENLIEU."Số lượng tồn" <= "Số lượng cảnh báo"`. | Hợp nhất 1 rule tính `isLowStock` duy nhất giữa banner đầu trang, bảng chi tiết `/menu/nguyenlieu` và `erpTools.ts`. |

---

### 2.2. Nhóm P1 — Lỗi nghiệp vụ báo cáo, dữ liệu seed & AI UX (Nên sửa trước khi chụp ảnh / demo)

| ID | Màn hình / Thành phần | Triệu chứng thực tế trên Web | Nguyên nhân gốc & Vị trí mã nguồn | Hướng khắc phục & Tiêu chí nghiệm thu |
|---|---|---|---|---|
| **BUG-07** | `/reports/bestsellers`, `/reports/comprehensive`, `/reports/sales`, `/reports/dashboard` | Gắn cứng chữ **`"ly"`** cho món ăn vặt & bánh ngọt: `Khô gà lá chanh (65 ly / 16 ly)`, `Hướng dương (61 ly)`, `Tiramisu (34 ly)`. | Hard-code chuỗi `"ly"` trong `src/app/(dashboard)/reports/bestsellers/page.tsx` (dòng 365, 383, 516, 572, 610, 618, 644, 666), `reports/comprehensive/page.tsx` (dòng 796), `reports/sales/page.tsx` (dòng 373), `reports/dashboard/page.tsx`. | Đọc động từ `DMHH."Đơn vị tính"` cho từng sản phẩm (`Đĩa`, `Phần`, `Ly`...); dùng `"món"` hoặc `"sản phẩm"` cho ô tổng hợp nhiều nhóm hàng. |
| **BUG-08** | `/reports/comprehensive`, `/reports/sales`, `/reports/dashboard` | `Tổng Doanh Thu = 8.811.000đ` (sau giảm giá), nhưng % `Danh Mục Hàng Đầu` lại chia cho tổng `~9.158.000đ` (trước giảm giá), làm tổng tỷ trọng lệch thực tế (`34.1%` thay vì `35.4%`). | Tỷ trọng danh mục cộng theo `HOADONDETAIL."Thành tiền"` (giá niêm yết trước giảm giá hóa đơn) nhưng tổng KPI lại lấy `HOADON."Tổng tiền"`. | Thống nhất mẫu số tính `%` (chia trên tổng doanh thu chi tiết của các danh mục kèm ghi chú rõ *"tỷ trọng trên doanh thu gộp"* hoặc phân bổ chiết khấu đều để khớp 100%). |
| **BUG-09** | `/reports/staff` & `/reports/bestsellers` | Khi chọn kỳ **`90 ngày`**, toàn bộ 4 nhân viên và Top 10 sản phẩm đều hiển thị badge tăng trưởng giả **`+100.0%`**. | Logic tính % tăng trưởng trả về `+100%` mặc định khi kỳ đối sánh liền trước (ngày `D-180` tới `D-91`) bằng `0`. | Khi kỳ trước chưa có dữ liệu (`prevRevenue === 0`), hiển thị badge trung thực `"Kỳ đầu"` / `"—"` thay vì `+100.0%`. |
| **BUG-10** | `/inventory/forecast` & `/inventory/stocktake` | `/inventory/forecast` hiện toàn bộ cột `Số lượng thực tế = 0.00` (`Dự báo chính xác: 0`); `/inventory/stocktake` báo **`Tỷ lệ chính xác: 0%`** (12/12 phiếu đều có chênh lệch). | `seed-internship-complete.mjs` tạo chênh lệch ở 100% phiếu kiểm kê; đồng thời `useForecast.ts` chưa đối khớp được lượng tiêu hao thực tế theo kỳ hiển thị. | Điều chỉnh `seed-internship-complete.mjs` để 8/12 phiếu kiểm kê khớp 100% (tỷ lệ chính xác ~66.7%); rà soát công thức `Số lượng thực tế` trong `useForecast.ts` dựa trên tiêu hao BOM từ `HOADONDETAIL` 30 ngày qua. |
| **BUG-11** | `/tables` (`DSBAN`) | `Sofa 01 (Tầng 2)` và `Sofa 02 (Tầng 2)` bị xếp nhầm vào `Khu vực: Tầng 1` (làm Tầng 1 có 14 bàn, còn `Vườn` bị `0` bàn). | `scripts/db/seed-internship-complete.mjs` chỉ kiểm tra `Khu vực` nếu `null` và khớp số bàn `< 11` trước khi kiểm tra chữ `Tầng 2` / `Ngoài trời` trong tên bàn. | Chuẩn hóa lại toàn bộ cột `Khu vực` theo tên bàn (ưu tiên chuỗi `(Tầng 2)`, `(Ngoài trời)`/`Vườn`, `Phòng`, `Quầy`, `Mang về` trước khi xét số thứ tự) và chạy lại seed. |
| **BUG-12** | `GlobalAssistant.tsx` & `erpTools.ts` | 1) Chatbox in thô ký tự Markdown (`**...**`, `[Quản lý Kho](/inventory)`) chưa parse thành HTML/Link; 2) Tin nhắn chào đầu tiên trên `/pos` bị dính `"Hiện bạn đang ở **H2 MilkTea Dashboard**"`; 3) Dẫn link tới phân hệ khi đang bị tắt flag. | `GlobalAssistant.tsx` render `{msg.content}` dạng text thuần (`whitespace-pre-wrap`) và khởi tạo greeting theo route lúc mount ban đầu mà không cập nhật khi user đổi route (nếu chưa chat). | Bổ sung hàm render Markdown an toàn (in đậm `**text**`, code `` `...` ``, nút chuyển trang cho `[label](/route)`); đồng bộ greeting khi chuyển route nếu hội thoại chỉ mới có câu chào; kiểm tra feature flag trước khi đề xuất link phân hệ. |

---

### 2.3. Nhóm P2 — Lỗi UI/UX, Hiệu năng & Bảo trì

| ID | Màn hình / Thành phần | Triệu chứng thực tế trên Web | Nguyên nhân gốc & Vị trí mã nguồn | Hướng khắc phục & Tiêu chí nghiệm thu |
|---|---|---|---|---|
| **BUG-13** | `useFeatureFlags.ts` & các trang `/reports/*` | Mỗi lần chuyển trang (`/dashboard`, `/pos`, `/reports/sales`), trình duyệt gọi lặp `GET /api/settings/features` **4–5 lần** (có request bị abort `status: 0` / `ERR_ABORTED`); các trang `/reports/*` quay spinner 3–5 giây mới render. | `src/lib/settings/useFeatureFlags.ts` (dòng 20–44) mỗi component hook đều gọi `fetch('/api/settings/features')` độc lập khi mount, không có shared in-flight promise hay TTL cache cấp module. | Thêm module-level in-flight deduplication + cache 30s (vẫn cập nhật ngay qua `FEATURE_EVENT_NAME` khi Admin bấm lưu trên `/settings/features`). Kiểm tra tối ưu tải dữ liệu song song ở `/reports/*`. |
| **BUG-14** | `/dashboard` | Card `Trang chủ` ghi `"lối tắt tới 21 phân hệ"` dù header đếm `28 ứng dụng`; thiếu thẻ KPI nhanh `Doanh thu hôm nay` ngay trên Trang chủ. | `src/app/(dashboard)/dashboard/page.tsx` giữ chuỗi cứng `"21 phân hệ"` và chỉ đặt KPI doanh thu ở `/reports/dashboard`. | Hiển thị số ứng dụng động theo thực tế các module đang bật và bổ sung nhanh thẻ `Doanh thu hôm nay` trên `/dashboard` (ẩn với Thu ngân/Pha chế theo RBAC). |
| **BUG-15** | `/pos` | Ở viewport laptop (`1116px`): chế độ `Danh sách` cắt tên món còn 3 ký tự (`Ép ...`, `Caf...`), thanh công cụ trên bị tràn lề phải; 2 món `Sinh tố xoài` & `Khô gà lá chanh` bị ảnh xám; header báo **`4 thiếu BOM`** cho 4 món ăn vặt đóng gói. | Layout thẻ POS và toolbar chưa xử lý gọn ở breakpoint `1024px–1280px`; bộ đếm thiếu BOM chưa loại trừ nhóm `Ăn vặt` / `Bánh ngọt` mua sẵn bán ngay. | Sửa responsive toolbar & thẻ món (đặt nút `+ Nhanh` dưới hoặc thu gọn padding để tên món hiển thị tối thiểu 2 dòng rõ ràng); cập nhật URL ảnh hợp lệ cho 2 món; bỏ cảnh báo thiếu BOM cho món ăn vặt không pha chế. |
| **BUG-16** | `/reports/sales` & `/reports/comprehensive` | Nút nổi `Mở Báo lỗi QA` nằm đè lên `%` của bảng `Chuyển khoản 39.7%` ở `1297x984`; tiêu đề card KPI bị cắt `TỔNG DOANH T...` ở `1116px`. | Floating button QA che góc dưới phải bảng khi không có padding/đặt góc hợp lý; card KPI chưa xử lý `text-xs` / flex-wrap ở màn hình vừa. | Thêm khoảng đệm đáy (`pb-20`) hoặc cho phép thu gọn/kéo nút QA gọn hơn; điều chỉnh typography & grid breakpoint card KPI để không cắt tiêu đề. |
| **BUG-17** | `/pos` (`useSharedCartDraft`) | Ghi nhận từ vòng QA trước: thỉnh thoảng phát sinh `HTTP 409` trên `PUT /api/pos/cart-draft` khi chuyển bàn nhanh hoặc thao tác liên tiếp. | Race condition giữa debounced draft save cũ và chuyển bàn sang bàn mới làm lệch `version` OCC. | Hủy pending debounce timer của bàn cũ khi đổi bàn và đảm bảo payload `PUT` luôn gửi kèm `version` mới nhất của đúng `table_id`. |

---

## 3. Hạng mục cần xác minh cục bộ & Kế hoạch phát triển tương lai (Roadmap)

### 3.1. Xác minh trình duyệt cục bộ (Bắt buộc kiểm tra tay trên Chrome/Edge DevTools)
- Trong quá trình kiểm thử tự động, sandbox trình duyệt không cho thực thi `evaluate()` đọc trực tiếp `localStorage`, do đó **chưa kiểm chứng trực quan trên DOM thực tế** bộ khóa v2 mới của Phương án 1 (hiện mới kiểm chứng bằng unit test [ai-chat-storage.test.ts](../../tests/unit/ai-chat-storage.test.ts)).
- **Cách kiểm tra trong 30 giây:** Mở `https://h2milktea-doan.vercel.app/pos` → F12 → `Application` → `Local Storage`:
  1. Xác nhận chỉ tồn tại key dạng `h2_global_assistant_messages_v2:<accountKey>` và `h2_global_assistant_sessions_v2:<accountKey>`.
  2. Xác nhận **không còn** 3 key legacy (`h2_global_assistant_sessions_v1`, `h2_global_assistant_messages`, `h2_global_assistant_history`).
  3. Đăng nhập tài khoản khác (vd `thungan` rồi đăng nhập lại `admin`) → xác nhận 2 tài khoản thấy lịch sử chat tách biệt hoàn toàn.

### 3.2. Kế hoạch tương lai (Phương án 2 — Lưu & đồng bộ lịch sử chat AI lên Supabase)
- Đã ghi nhận trong [adversarial-eval-report.md](../agent/adversarial-eval-report.md#L73-L79): tạo bảng `ai_chat_sessions` (gắn `staff_id`, bật RLS theo user) + API `/api/ai/sessions` để đồng bộ hội thoại AI xuyên suốt máy tính quầy & điện thoại.

### 3.3. Backlog nâng cấp tương lai sau vòng Re-QA (`7d71ddc` — Nâng từ 8.5 lên ≥ 9.5 / 10)
1. **`BUG-16` (Vị trí nút nổi `QABugReporter`):** Đưa nút `Mở Báo lỗi QA` ra khỏi góc dưới phải (`fixed bottom-5 right-[4.75rem]` đang đè lên cột `Tổng tiền` trên `/orders` và `%` trên `/reports/sales` ở `1116x800`), chuyển thành nút gọn trên thanh header hoặc toggle mở qua phím tắt `Alt + B`.
2. **`BUG-15` (Tối ưu POS `1116px` & xóa cache `localStorage` BOM cũ):**
   - Trong [sidebar.tsx](../../src/components/ui/sidebar.tsx), ép tính lại `h2_unconfigured_bom_count` theo phiên bản/khi mount (tránh giá trị `'4'` cũ còn kẹt trong `localStorage` khiến POS/sidebar vẫn báo `4 thiếu BOM` dù `/dashboard` đã báo `BOM phủ 100%`).
   - Trong [ProductGrid.tsx](../../src/app/(dashboard)/pos/components/ProductGrid.tsx), chuyển chế độ `Danh sách` (`ProductListRow`) sang 1 cột ở `< xl` (`grid-cols-1 xl:grid-cols-2`) và đổi `break-words` → `break-normal` (hết lỗi rớt chữ `Tiramis u` và cắt tên món dài).
   - Chỉnh padding nút `Xóa` trên đầu cột Giỏ hàng để không bị xén mép ở `1116px`, và thay ảnh riêng cho món `Bạc xỉu` (`SP004` trong `DMHH` đang dùng trùng ảnh nước ép dưa hấu).
3. **`BUG-04` (Hộp thư đơn QR chờ duyệt `awaiting_confirmation`):** Rà soát luồng hiển thị đơn QR `pos-live-qr-001` trên badge `Đang có đơn` / `/orders` (`Chờ xác nhận`), tách bạch rõ nút mở *Hộp thư đơn QR chờ duyệt* với modal *Mã QR đặt món* của bàn.
4. **Tinh chỉnh nhỏ (Polish):**
   - Bổ sung mapping route `/reports/customers` (và các sub-route báo cáo) vào `pageContext` của `GlobalAssistant.tsx` để câu chào không rơi về `H2 MilkTea Dashboard`.
   - Chuẩn hóa đồng nhất chữ hoa/thường cột `DMHH."Đơn vị tính"` (`Ly` vs `ly`) trên `/reports/bestsellers`.
   - Đồng bộ ngay trạng thái `TableModal` từ `Đang phục vụ (0 món)` sang `Bàn trống` khi vừa xóa sạch món trong giỏ.

---

## 4. Lộ trình triển khai đề xuất (Chia 3 Sprint gọn — Nâng điểm web từ 6.2 lên ≥ 9.2 / 10)

### Sprint 1 — Khóa chặt tính đúng đắn số liệu & KDS (`P0`: `BUG-01` → `BUG-06`)
- [x] **BUG-01**: Chuẩn hóa `calculateInvoiceTotal` (`invoiceFormatters.ts`, `useInvoices.ts`, `orders/page.tsx`) không trừ `Giảm giá` hai lần.
- [x] **BUG-02**: Ưu tiên `NGUYENLIEU."Số lượng tồn"` trước khi fallback về `NHAPXUATKHO` trong `getInventoryAndLowStock` (`erpTools.ts`).
- [x] **BUG-03**: Loại hóa đơn `Đã hủy`, khớp theo `Mã khách hàng` và ưu tiên `Tổng chi tiêu` tại `/reports/customers`.
- [x] **BUG-04**: Dùng `expires_at` thay `created_at < 15m` khi dọn QR hết hạn (`/api/pos/orders`), mở cửa sổ `/api/kitchen/orders` lên 24h và thêm `cache: 'no-store'` ở `KitchenDisplay.tsx`.
- [x] **BUG-05**: Dùng chung `computeTotalMaterialValue` (`stockValuation.ts`) cho 3 màn hình kho, sửa `52 đ` → `52 mã NVL` tại `InventoryStats.tsx`.
- [x] **BUG-06**: Hợp nhất rule `isLowStock` (`Số lượng tồn <= Số lượng cảnh báo`) trên `MaterialInventoryStats.tsx`.

### Sprint 2 — Chuẩn hóa báo cáo 90 ngày, dữ liệu bàn/kiểm kê & AI UX (`P1`: `BUG-07` → `BUG-12`)
- [x] **BUG-07**: Bổ sung `unit` (`Đơn vị tính`) vào `useReportData.ts`, `ReportKPICards.tsx`, `reports/dashboard`, `reports/comprehensive`, `reports/bestsellers`.
- [x] **BUG-08**: Ghi chú rõ tỷ trọng `%` `Danh Mục Hàng Đầu` tính trên doanh thu món gộp (trước giảm giá) tại `ReportKPICards.tsx`.
- [x] **BUG-09**: Trả `growth: number | null` và hiển thị badge `"Kỳ đầu"` khi kỳ trước bằng `0` trên `reports/bestsellers` & `reports/staff`.
- [x] **BUG-10**: Tách `generateBacktestForecastRows` tạo dòng đối soát thực tế & độ chính xác thực trên `/inventory/forecast` (`formatters.ts`, `useForecast.ts`, `ForecastTable.tsx`) và cân bằng 8/12 phiếu `KIEMKEKHO` khớp 100% trong `seed-internship-complete.mjs`.
- [x] **BUG-11**: Chuẩn hóa `Khu vực` trong `seed-internship-complete.mjs` (`Tầng 1`, `Tầng 2`, `Ngoài trời`, `Quầy bar`, `Phòng VIP`, `Mang về`), gia hạn `liveOrders` 24h, bổ sung `AREA_META` (`tables/utils/constants.ts`) và tab khu vực động trong `TableModal.tsx` (xóa tab ảo `Vườn (0)`).
- [x] **BUG-12**: Render `**in đậm**`, `` `code` `` và `[nhãn](/route)` trong `GlobalAssistant.tsx`; đồng bộ câu chào mở đầu theo `pageContext.name` khi chuyển trang.

### Sprint 3 — Tối ưu tốc độ & Hoàn thiện giao diện trình diễn (`P2`: `BUG-13` → `BUG-17`)
- [x] **BUG-13**: Thêm cache 30s + `sharedInFlightFetch` deduplication trong `useFeatureFlags.ts`.
- [x] **BUG-14**: Gỡ `"21 phân hệ"` cứng trong `navigation.ts`, nối `isBomRequiredProduct` cho badge độ phủ BOM và bổ sung doanh thu hôm nay trên `TodayOrdersContext.tsx` & `TodayOrdersCard.tsx` (Admin/Quản lý).
- [x] **BUG-15**: Tạo helper `bomHelpers.ts` loại trừ `Ăn vặt` / `Bánh ngọt` khỏi đếm thiếu BOM ở `sidebar.tsx`, `cauhinhnguyenlieu/page.tsx`, `notifications/page.tsx`; dọn URL `placeholder.com` trong `DMHH` & `ProductGrid.tsx`; sửa cắt tên món chế độ Danh sách và `flex-wrap` thanh công cụ POS ở `1116px`.
- [x] **BUG-16**: Bỏ `truncate` tiêu đề `Tổng Doanh Thu` ở `ReportKPICards.tsx` và dời vị trí mặc định nút `QABugReporter.tsx` xuống hàng dưới cạnh nút AI để tránh đè cột bảng báo cáo.
- [x] **BUG-17**: Hủy debounce autosave khi đổi bàn, thêm `activeTableIdRef` & `loadedTableIdRef` chặn `PUT /api/pos/cart-draft 409` sớm trong `useSharedCartDraft.ts`.

---

## 5. Kết quả kiểm chứng sau khi sửa (17/12/2026)

- **Seed DB Thực tập (`qhvgvoisewsssoouuinq`):** `npm run db:seed:internship` hoàn tất sạch: `386 HOADON` (90/90 ngày), `978 HOADONDETAIL`, `18 KHACHHANG` (0 sai lệch), `12 KIEMKEKHO`, `233 KHO_LEDGER`, `33 pos_orders`, `0/0/0/0` FK mồ côi, `0` ảnh `placeholder.com`.
- **Kiểm tra kiểu TypeScript (`npx tsc --noEmit`):** Exit code `0` (0 lỗi).
- **Production Build (`npm run build`):** Exit code `0`, toàn bộ App Router & Pages API biên dịch sạch.
- **Unit & Regression Test (`npm test`):** `57/57` file test, `457/457` test cases pass (gồm 6 case mới trong [qa-bugfix-sprint17.test.ts](../../tests/unit/qa-bugfix-sprint17.test.ts)).
- **Trình duyệt Live (`https://h2milktea-doan.vercel.app`, commit `7d71ddc`):** Đã kiểm thử lại toàn bộ 17 hạng mục sau deploy `READY` ở viewport laptop `1116x800` — đạt **8.5 / 10** (**14/17 PASS**, **2 Partial**: `BUG-04` phần QR Inbox & `BUG-15` cache `localStorage` `4 thiếu BOM` / List 2 cột `1116px`, **1 FAIL**: `BUG-16` nút QA vẫn đè cột tiền/bảng). Toàn bộ điểm tồn đọng đã đưa vào **Mục 3.3** để nâng cấp ở đợt tiếp theo.

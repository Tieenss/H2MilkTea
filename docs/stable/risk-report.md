# Báo cáo Phân tích Rủi ro & Hiện trạng Nhánh `master` (`H2MilkTea`)

> **Mục tiêu:** Tổng hợp toàn bộ rủi ro thực tế, xung đột giữa KDS, Kho/BOM, POS, QR Order, Bảo mật API và Feature Flags trên nhánh `master` trước khi bước vào **PHASE B (Khắc phục có test)** để chốt nhánh `stable` phục vụ báo cáo thực tập.
>
> **Nguyên tắc kiểm toán:** Chỉ báo cáo những gì đã đọc và kiểm chứng trực tiếp trong mã nguồn, schema SQL và kết quả chạy lệnh thực tế. Những điểm chưa truy vấn trực tiếp (ví dụ dữ liệu bản ghi đang lưu trên DB Staging `app_settings`) được ghi rõ là **"Chưa chứng minh"**.

---

## 1. Thông tin tổng quan & Môi trường kiểm toán

- **Nhánh & Commit kiểm toán:** `master` — commit `c2655ce`
- **Kiểm tra an toàn môi trường (`node scripts/check-env.mjs`):** **PASS**
  - Project Ref hiện tại: `qhvgvoisewsssoouuinq` (Staging)
  - Danh sách Ref cấm (`FORBIDDEN_SUPABASE_REFS`): `[yeblrlzyellcawfleeox, uhnrkyzicqhozwlimvew]`
- **Nguồn Báo cáo thực tập V3 đối chiếu:**
  - Thư mục `docs/report/source/` không tồn tại trong cây thư mục `master` của `H2MilkTea` (nhánh `docs/report-v4` chỉ chứa bản Markdown đồ án cũ hơn).
  - Đã đối chiếu trực tiếp từ file: `d:\Documents\InternZeroCost\Báo cáo thực tập\6. BÁO CÁO THỰC TẬP - BẢN HOÀN CHỈNH V3 - Trần Văn Tiến.docx`.
- **Kết quả chạy bộ kiểm thử (`npx vitest run`):**
  - **46 / 46** tệp test xanh (`pass`)
  - **343 / 343** ca kiểm thử đạt (`pass`), **0** thất bại (`fail`), **0** bị bỏ qua (`skip`), thời gian chạy `4.42s`.
  - *Lưu ý:* `tests/e2e/h2milktea-e2e.spec.ts` là kịch bản Playwright E2E, chưa chạy qua Vitest.
- **Kết quả kiểm tra TypeScript (`npx tsc --noEmit`):**
  - Có **65 lỗi TypeScript** đang bị ẩn khi build vì `next.config.ts:9-14` đặt `eslint: { ignoreDuringBuilds: true }` và `typescript: { ignoreBuildErrors: true }`.
- **Tổng quan quy mô hiện tại trên `master`:**
  - `40` trang (`src/app/**/page.tsx`)
  - `37` tệp API route (`32` trong `src/app/api/**/route.ts` + `5` trong `src/pages/api/**/*.ts`)

---

## 2. Bảng tổng hợp Rủi ro & Xung đột (KDS, Kho/BOM, POS, QR, Bảo mật, Feature Flags)

| Mã | Phân loại & Mức độ | File:Dòng | Cơ chế gây lỗi & Bằng chứng thực tế | Đề xuất sửa tối thiểu |
|---|---|---|---|---|
| **R-01** | **Lỗi thật** \| **P0** | `supabase/migrations/202610180004_pos_core_rpc.sql:153-164`<br>`src/app/api/pos/checkout/route.ts:384-401,495-521` | **Lệch hành vi giữa RPC `pos_pay_order` và nhánh JS fallback:** Khi RPC `pos_pay_order` chạy thành công, RPC chỉ `set payment_status = 'paid'` cho `linked_order_ids`; **KHÔNG** đặt `order_status = 'completed'`, **KHÔNG** đặt `kitchen_status = 'served'`, **KHÔNG** xử lý các đơn `unpaid` của bàn khi `linked_order_ids` rỗng, và `checkout/route.ts:395` trả về ngay mà **không broadcast realtime** tới `qr-order:<tracking_token>`. Ngược lại, nhánh fallback (dòng `495-521`) cập nhật cả 3 trường. Hệ quả: đơn QR sau thanh toán vẫn giữ `order_status = 'accepted'`. | Cập nhật RPC `pos_pay_order` (migration mới + file rollback) để đặt đồng bộ `payment_status = 'paid'`, `order_status = 'completed'`, `kitchen_status = 'served'` cho cả `linked_order_ids` lẫn các đơn `unpaid` cùng `table_id`. Trong `checkout/route.ts`, sau khi RPC trả thành công, thực hiện broadcast `order-status` (có timeout) tới các `tracking_token` vừa tất toán. |
| **R-02** | **Lỗi thật** \| **P0** | `src/app/(dashboard)/pos/hooks/usePOS.ts:1267,1327`<br>`supabase/migrations/202610180004_pos_core_rpc.sql:44-100` | **Hai thiết bị thanh toán cùng một bàn tạo 2 hóa đơn trùng & trừ kho BOM 2 lần:** Mỗi máy tự sinh `invoiceId = generateId('INV')` độc lập rồi gán `idempotencyKey = invoiceId`. Hai máy bấm thanh toán cùng lúc gửi 2 `idempotencyKey` khác nhau → vượt qua bước kiểm tra `where idempotency_key = v_idempotency_key`. RPC có khóa `DSBAN ... for update` (dòng `62`), nhưng **không kiểm tra** bàn đã `'Trống'`, `pos_cart_drafts` đã bị xóa, hay `linked_order_ids` đã `'paid'` chưa → cả hai cùng insert vào `HOADON` & `HOADONDETAIL`. | Trong RPC `pos_pay_order` (sau khi `for update` trên `DSBAN`), kiểm tra nếu `linked_order_ids` đã có đơn `payment_status = 'paid'` hoặc bàn tại chỗ đã `'Trống'` và không còn draft thì trả idempotent về hóa đơn đã tạo (hoặc 409) thay vì chèn mới. Trên client (`usePOS.ts`), neo `idempotencyKey` theo `tableId + draftVersion` (hoặc danh sách `orderIds`) thay vì sinh ngẫu nhiên mới mỗi lần bấm. |
| **R-03** | **Lỗi thật** \| **P0** | `src/app/api/db/route.ts:350-373`<br>`src/app/(dashboard)/menu/nguyenlieu/hooks/useMaterialInventory.ts:23-67`<br>`src/app/(dashboard)/menu/cauhinhnguyenlieu/hooks/useProductMaterialInventory.ts:44-120` | **Hủy hóa đơn (xóa mềm) KHÔNG hoàn lại tồn kho nguyên liệu:** Khi hủy hóa đơn qua `/api/db` (`HOADON delete`), hệ thống chỉ cập nhật `HOADON['Trạng thái'] = 'Đã hủy'` và giữ nguyên `HOADONDETAIL`. Cả `useMaterialInventory.ts` và `useProductMaterialInventory.ts` chỉ tải `HOADONDETAIL` mà **không tải bảng `HOADON`** để lọc bỏ các hóa đơn `'Đã hủy'`. Mọi hóa đơn đã hủy vẫn tiếp tục bị tính vào `soLuongBan`. | Tải kèm `HOADON` (hoặc tạo helper dùng chung trên server/client) để loại trừ mọi dòng `HOADONDETAIL` có `IDHOADON` thuộc hóa đơn có `Trạng thái === 'Đã hủy'` khỏi phép tính `soLuongBan`. |
| **R-04** | **Lỗi thật** \| **P1** | `src/app/(dashboard)/menu/nguyenlieu/hooks/useMaterialInventory.ts:40-101`<br>`src/lib/ai/erpTools.ts:495-573`<br>`src/app/api/pos/checkout/route.ts:162,384-401,459-473`<br>`supabase/staging_schema_init.sql:107-116` | **Bất nhất công thức tính tồn kho giữa 3 nơi (UI Kho, AI Agent, Checkout Fallback):**<br>1) `useMaterialInventory.ts`: tính `Nhập(Hoàn thành) - Xuất(Hoàn thành) - BOM(HOADONDETAIL)`, nhưng kẹp `Math.max(0, tonKho)` ở dòng `100` (che giấu tồn âm).<br>2) `erpTools.ts` (`getInventoryAndLowStock`): chỉ cộng/trừ `NHAPXUATKHO` (không lọc `TrangThai === 'Hoàn thành'`, **không trừ BOM từ `HOADONDETAIL × CAUHINH`**) → AI báo tồn kho sai lệch hoàn toàn với màn hình Kho.<br>3) `checkout/route.ts:459-473`: cập nhật cột `NGUYENLIEU['Số lượng tồn']`, nhưng cột này **không tồn tại** trong `staging_schema_init.sql:107-116` lẫn `api/db/route.ts:40-46`; đoạn này cũng bị bỏ qua khi RPC thành công và đọc `liveNguyenlieu` trước khi trừ (không nguyên tử). | Thống nhất **1 nguồn công thức chuẩn duy nhất** (Single Source of Truth): `Nhập(Hoàn thành) - Xuất(Hoàn thành) - BOM(HOADON khác 'Đã hủy')`, dùng chung cho UI Kho, BOM và `erpTools.getInventoryAndLowStock`. Quyết định rõ hiển thị tồn âm thật hoặc cảnh báo thiếu hụt rõ ràng. |
| **R-05** | **Lỗi thật** \| **P1** | `supabase/migrations/202610180004_pos_core_rpc.sql:250-255`<br>`src/app/api/pos/transfer-table/route.ts:31-35,93-97`<br>`src/pages/api/kitchen/orders.ts:30` | **Chuyển/gộp bàn không cập nhật `table_name` cho đơn KDS & lỗi cast `uuid` khi gọi RPC:** Cả RPC `pos_transfer_table_cart` và fallback `transfer-table/route.ts` chỉ cập nhật `table_id = v_target_id` trên `pos_orders` mà **không cập nhật `table_name`**. KDS đọc `order.table_name` (`kitchen/orders.ts:30`) → đơn sau chuyển bàn vẫn hiện tên bàn cũ trên Bếp. Ngoài ra `transfer-table/route.ts:34` truyền trực tiếp `staff.id` (có thể là chuỗi `'staff_pos'`) vào tham số `p_staff_id uuid` của RPC, dễ gây lỗi Postgres rơi xuống fallback không nguyên tử. | Tra cứu `Tên bàn` từ `DSBAN` theo `targetTableId` để cập nhật cả `table_id` và `table_name` trên `pos_orders` trong RPC (migration + rollback) và fallback; dùng `getSafeStaffUuid(staff.id)` khi gọi RPC. |
| **R-06** | **Lỗi thật** \| **P0 (Bảo mật)** | `src/middleware.ts:13-21`<br>`src/app/api/auth/create-user/route.ts:39-138`<br>`src/app/api/db/route.ts:139-225`<br>`src/app/api/print/dispatch/route.ts:45-119`<br>`src/pages/api/payment/sepay-webhook.ts:55-65,162`<br>`src/app/api/auth/change-password/route.ts:9-119`<br>`src/pages/api/kitchen/clear-stale.ts` | **Lỗ hổng xác thực & phân quyền trên nhiều API route** (vì `middleware.ts:13` bỏ qua mọi `/api/*`):<br>• `POST /api/auth/create-user`: Không kiểm tra đăng nhập/Admin — ai cũng tạo được tài khoản quyền `Admin` (kể cả ghi đè `allowOverwrite`).<br>• `GET /api/db`: Không kiểm tra `getAuthenticatedStaff` — công khai toàn bộ 11 bảng (`HOADON`, `KHACHHANG`, `DSNV` lộ email/SĐT/địa chỉ, `NHAPXUATKHO`...).<br>• `POST /api/db`: Nhân viên thường vẫn có thể ghi/xóa `NHAPXUATKHO`, `KIEMKEKHO`, `NHACUNGCAP`, `NGUYENLIEU`, `CAUHINH`, `DMHH` và có thể lách quyền hủy hóa đơn bằng `action: 'update'` đặt `'Trạng thái': 'Đã hủy'`.<br>• `GET /api/print/dispatch`: Không kiểm tra đăng nhập; `?claim=1` cho phép người ngoài lấy & xóa sạch hàng đợi in.<br>• `POST /api/payment/sepay-webhook`: Thiếu `SEPAY_API_KEY` sẽ bỏ qua xác thực hoàn toàn (fail-open); dòng `162` update `pos_orders` theo `table_id` không lọc `payment_status = 'unpaid'`.<br>• `POST /api/auth/change-password`: Không kiểm tra cookie session và không giới hạn tần suất (dù có check `currentPassword`).<br>• `POST /api/kitchen/clear-stale`: Chỉ check đăng nhập, không giới hạn vai trò Quản lý/Admin. | Bổ sung `getAuthenticatedStaff` + `getStaffRole` cho `create-user`, `GET /api/db`, `POST /api/db` (chặn ghi/xóa bảng nhạy cảm với vai trò thấp & chặn update `'Trạng thái': 'Đã hủy'`), `GET /api/print/dispatch`; đặt chế độ fail-closed (hoặc chặn 404 theo cờ) cho `sepay-webhook`. |
| **R-07** | **Lỗi thật** \| **P1** | `src/app/api/pos/orders/decision/route.ts:193`<br>`src/app/api/orders/route.ts:385`<br>`src/app/api/orders/cancel/route.ts:62,129`<br>`src/pages/api/kitchen/update-order.ts:29` | **Treo API vô hạn khi Supabase Realtime lỗi/rớt mạng:** Cả 4 route dùng `await new Promise<void>((resolve) => channel.subscribe((status) => { if (status === 'SUBSCRIBED') resolve(); }))` mà không có `setTimeout` và không bắt `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` (khác với `print/dispatch/route.ts:274-282` đã có timeout 900ms). | Tách helper `broadcastWithTimeout` (timeout 1.500ms, xử lý đủ `SUBSCRIBED` / `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED`) dùng chung cho cả 4 route. |
| **R-08** | **Lỗi thật** \| **P1** | `src/app/api/pos/orders/decision/route.ts:68`<br>`src/app/api/settings/features/route.ts:14,30-54`<br>`src/lib/settings/useFeatureFlags.ts:15,22-29`<br>`src/lib/settings/featureFlags.ts:41` | **Lệch key `app_settings` & DB/localStorage ghi đè mặc định code:**<br>1) `decision/route.ts:68` đọc nhầm key `'h2_system_features_config'` (tên key localStorage) thay vì `'system_features_config'` như `api/settings/features/route.ts:14` và `api/orders/route.ts:178` → logic tự đặt `kitchen_status = 'served'` khi tắt KDS không đọc được cờ từ DB.<br>2) `useFeatureFlags.ts` luôn tải từ DB & `localStorage` rồi ghi đè `DEFAULT_FEATURE_CONFIG`. Vì vậy đổi giá trị mặc định trong `featureFlags.ts` sẽ **không có hiệu lực** nếu DB/localStorage đã từng lưu bản ghi cũ.<br>*(Giá trị bản ghi thực tế đang nằm trong bảng `app_settings` của DB Staging: **Chưa chứng minh** vì Phase A chưa truy vấn dữ liệu bảng DB trực tiếp).* | Sửa key ở `decision/route.ts:68` thành `'system_features_config'`; thêm cơ chế server-side lock/override trong `api/settings/features/route.ts` và `normalizeFeatureConfig` cho các cờ cần cưỡng chế trên nhánh `stable`. |
| **R-09** | **Lỗi thật** \| **P2** | `src/pages/api/payment/sepay-webhook.ts:167`<br>`src/components/GlobalPosSyncProvider.tsx:463,477`<br>`src/app/(dashboard)/pos/hooks/usePOS.ts:675-676`<br>`src/app/api/orders/route.ts:241-254`<br>`src/app/(dashboard)/kitchen/components/KitchenDisplay.tsx` vs `src/app/(dashboard)/pos/components/kitchen/KitchenDisplay.tsx` | **Lệch kênh/sự kiện Realtime & Trùng component `KitchenDisplay.tsx`:**<br>• `sepay-webhook.ts:167` phát `'sepay_payment_received'` lên `'pos-all-cart-drafts-global'`, trong khi `GlobalPosSyncProvider.tsx:463` lắng nghe trên `'h2:global-pos-sync'`.<br>• `usePOS.ts:675` nghe `'service-call'` trên `'staff-service-calls'`, còn `GlobalPosSyncProvider.tsx:477` nghe `'service_call'` trên `'h2:global-pos-sync'`.<br>• `orders/route.ts:241-254` gọi `notifyChannel.send()` rồi `removeChannel()` ngay mà chưa `subscribe()`.<br>• Tồn tại 2 bản `KitchenDisplay.tsx` (`kitchen/page.tsx:7` dùng bản trong `pos/components/kitchen/KitchenDisplay.tsx`, còn `kitchen/components/KitchenDisplay.tsx` là bản thừa nhưng cùng dùng kênh `'staff-pos-orders'`). | Đồng bộ tên kênh/sự kiện Realtime; gọi `subscribe` có timeout trước `send` ở `orders/route.ts`; đảm bảo không nơi nào import nhầm `KitchenDisplay` cũ. |
| **R-10** | **Lỗi thật** \| **P1** | `src/app/(dashboard)/inventory/forecast/components/SeasonalAnalysis.tsx:9-26`<br>`next.config.ts:9-14`<br>12 file có `router.push('/login')` | **Số liệu giả hardcode trong Dự báo kho, 65 lỗi TS ẩn, và 12 chỗ redirect sai `/login`:**<br>• `SeasonalAnalysis.tsx:9-26` hardcode 100% số liệu mùa & thứ trong tuần (`// Mock seasonal data`, `// Mock weekday data`), bỏ qua prop `data`.<br>• `next.config.ts` tắt kiểm tra TS/ESLint khi build, che giấu **65 lỗi TS**.<br>• 12 trang trong `src/app/(dashboard)/` gọi `router.push('/login')` (route `/login` không có trong `validRoutes`, bị rewrite sang `/not-found`). | Tính `SeasonalAnalysis` từ dữ liệu lịch sử thực tế (hoặc hiển thị thông báo chưa đủ dữ liệu); xử lý hết 65 lỗi TS; đổi toàn bộ 12 chỗ `router.push('/login')` sang `router.push('/')`. |
| **R-11** | **Lỗi thật** \| **P2** | `src/app/api/orders/route.ts:375-377` | **`PATCH /api/orders` khóa chuyển `orderStatus` sau khi đã `accepted`:** Điều kiện `if (body.orderStatus && current.order_status !== 'awaiting_confirmation') return 409` ngăn cập nhật `order_status` từ `accepted` sang `completed` hoặc `cancelled`. | Thay bằng bảng chuyển trạng thái hợp lệ (state machine) thay vì chỉ cho phép `awaiting_confirmation`. |
| **R-12** | **Lỗi thật** \| **P2** | `src/middleware.ts:62-66,78` | **6 route "ma" trong `validRoutes`:** Các đường dẫn `/inventory/products`, `/inventory/categories`, `/inventory/customers`, `/inventory/orders`, `/inventory/reports`, `/settings/store-info` được khai báo hợp lệ nhưng không có file `page.tsx`. | Gỡ khỏi `validRoutes` và thêm test tự động đối chiếu `src/app/**/page.tsx` với `validRoutes`. |
| **R-13** | **Rủi ro lý thuyết** \| **P2** | `src/app/(dashboard)/menu/nguyenlieu/hooks/useMaterialInventory.ts:23-28`<br>`src/app/api/pos/checkout/route.ts:159-164` | **Tải toàn bảng không giới hạn/phân trang & Race condition mức tải cao:** `useMaterialInventory` và `checkout` tải toàn bộ `DMHH`, `CAUHINH`, `NGUYENLIEU`, `HOADONDETAIL` mỗi lần chạy; riêng việc nhập/xuất kho đồng thời với bán hàng ở UI không khóa hàng (tuy nhiên tồn kho tính cộng dồn từ bản ghi bất biến nên ít mất dữ liệu nếu lọc đúng `TrangThai`). *(Chưa chứng minh ngưỡng suy giảm hiệu năng trên dữ liệu Staging thực tế).* | Giới hạn trường truy vấn (`select`), lọc theo hóa đơn hợp lệ trên server hoặc giữ gọn dữ liệu Staging trong phạm vi báo cáo. |

---

## 3. Giải đáp chi tiết 8 câu hỏi bắt buộc

### Câu 1: Trạng thái đơn (`order_status = completed`, `kitchen_status`, `/order/status`, luồng khép kín)
- **Hàm/nơi đặt `order_status = 'completed'`:**
  1. `src/app/api/pos/orders/decision/route.ts:76-78`: khi thu ngân gọi `decision === 'dismiss' || decision === 'complete'` (đặt `order_status = 'completed'`, `payment_status = 'paid'`).
  2. `src/app/api/pos/checkout/route.ts:502,514`: **chỉ chạy ở nhánh JS fallback** khi RPC `pos_pay_order` lỗi/không khả dụng. **Khi RPC `pos_pay_order` chạy thành công (`202610180004_pos_core_rpc.sql:153-164`), RPC KHÔNG đặt `order_status = 'completed'`, KHÔNG đặt `kitchen_status = 'served'`, và `checkout/route.ts:395` trả về ngay.**
  3. `src/pages/api/payment/sepay-webhook.ts:157`: khi webhook đối soát chuyển khoản theo `table_id`.
- **Hàm/nơi đặt `kitchen_status`:**
  1. Khởi tạo `'queued'`: `src/app/api/orders/route.ts:202`.
  2. Cập nhật `'preparing' | 'ready' | 'served'` từ KDS: `KitchenDisplay.tsx:739` gọi `PATCH /api/orders` (`orders/route.ts:363`) hoặc `POST /api/kitchen/update-order` (`src/pages/api/kitchen/update-order.ts:22`).
  3. Tự động đặt `'served'` khi nhận đơn QR lúc tắt KDS: `src/app/api/pos/orders/decision/route.ts:71` (nhưng hiện đọc sai key `app_settings` `'h2_system_features_config'`).
  4. Thanh toán JS fallback (`checkout/route.ts:500,512`) và SePay webhook (`sepay-webhook.ts:158`) đặt `'served'`.
- **Trang `/order/status` có phụ thuộc `kitchen_status` không?**
  - **CÓ.** `src/app/order/status/page.tsx:229-232,373,527`: bước hiển thị tiến trình lấy `kitchen_status === 'served'` (bước 3 "Đã ra bàn"), `'ready'` (bước 2 "Sẵn sàng"), `'preparing'` (bước 1 "Đang làm"), và chặn nút khách tự hủy khi `kitchen_status` là `'ready'` hoặc `'served'`.
- **Luồng `QR → POS duyệt → KDS → Thanh toán → Khách xem trạng thái` có khép kín không?**
  - **CHƯA khép kín hoàn toàn.** Nếu chạy qua RPC `pos_pay_order`, sau thanh toán đơn không lên `order_status = 'completed'`, không chuyển `kitchen_status = 'served'`, không dọn đơn nếu `linked_order_ids` rỗng, và không phát broadcast tới trang `/order/status` (khách phải chờ polling 8s mà trạng thái vẫn chỉ thấy `accepted` + `kitchen_status` cũ). Ngoài ra 4 API broadcast có thể bị treo khi Realtime lỗi (R-07).

### Câu 2: Trừ kho theo BOM, tính nguyên tử, double-click/2 máy, thiếu BOM, tồn âm, hoàn kho
- **Việc trừ tồn theo BOM nằm ở đâu?**
  - **Không nằm trong RPC `pos_pay_order`** (`202610180004_pos_core_rpc.sql`).
  - Thực tế tồn kho hiển thị tại UI Kho/BOM được **tính động phía client** trong `useMaterialInventory.ts:23-101` và `useProductMaterialInventory.ts:44-120` bằng công thức: `Nhập kho (Hoàn thành) - Xuất kho (Hoàn thành) - Tổng(HOADONDETAIL × CAUHINH)`.
  - Trong `src/app/api/pos/checkout/route.ts:459-473` có đoạn trừ trực tiếp vào cột `NGUYENLIEU['Số lượng tồn']`, nhưng cột này không có trong `staging_schema_init.sql:107-116`, và đoạn này bị bỏ qua hoàn toàn khi RPC `pos_pay_order` trả về thành công ở dòng `394-401`.
  - Riêng AI (`src/lib/ai/erpTools.ts:495-573`) tính tồn kho từ `NHAPXUATKHO` và hoàn toàn không trừ theo `HOADONDETAIL × CAUHINH`.
- **Có nguyên tử cùng giao dịch thanh toán không?**
  - Khi chạy RPC `pos_pay_order`: insert `HOADON`, `HOADONDETAIL`, trả bàn `DSBAN`, xóa `pos_cart_drafts` nằm trong 1 transaction Postgres (nhưng không đụng tới kho).
  - Khi chạy JS fallback (`checkout/route.ts:430-494`): các lệnh chạy tuần tự qua HTTP nên **không nguyên tử** nếu lỗi giữa chừng.
- **Bấm đúp / Hai máy cùng lúc có trừ kho 2 lần không?**
  - Bấm đúp **cùng 1 máy** với cùng `invoiceId`/`idempotencyKey`: được chặn nhờ kiểm tra `idempotency_key` / lỗi trùng PK `23505`.
  - **Hai máy cùng lúc thanh toán cùng 1 bàn:** Mỗi máy gọi `generateId('INV')` tạo `invoiceId` và `idempotencyKey` khác nhau (`usePOS.ts:1267,1327`) → RPC khóa bàn rồi vẫn tạo **2 hóa đơn khác nhau** và chèn **2 lần `HOADONDETAIL`** → phép tính tồn kho sẽ trừ **2 lần** (R-02).
- **Sản phẩm chưa cấu hình BOM thì sao?**
  - **Không chặn thanh toán** (`checkout/route.ts:286-380`). Hệ thống bỏ qua bước trừ cho món đó và trả về mảng cảnh báo `bomWarnings` + `bomAudit`.
- **Tồn kho có thể âm không?**
  - Phép tính gốc `nhapKho - xuatKho - soLuongBan` có thể cho kết quả âm, nhưng UI (`useMaterialInventory.ts:100`) và fallback (`checkout/route.ts:466`) đều kẹp `Math.max(0, ...)` nên **giấu tồn âm thành `0`**.
- **Hủy hóa đơn có hoàn kho không?**
  - **KHÔNG.** Hủy hóa đơn (`api/db/route.ts:350-373`) chỉ đánh dấu `HOADON['Trạng thái'] = 'Đã hủy'` và giữ nguyên `HOADONDETAIL`. Do `useMaterialInventory.ts` và `useProductMaterialInventory.ts` không lọc bỏ hóa đơn `'Đã hủy'`, tồn kho không được hoàn lại (R-03).

### Câu 3: Chuyển/gộp bàn với đơn đã gửi KDS
- Cả RPC (`202610180004_pos_core_rpc.sql:250-255`) và fallback (`transfer-table/route.ts:93-97`) đều cập nhật `pos_orders.table_id = targetTableId` cho đơn chưa thanh toán, nhưng **KHÔNG cập nhật `table_name`**. Màn hình KDS hiển thị theo `order.table_name` nên **đơn đã gửi KDS không đổi tên bàn sang bàn mới** (R-05).

### Câu 4: Realtime & Polling của KDS và Hộp thư QR
- **KDS (`src/app/(dashboard)/pos/components/kitchen/KitchenDisplay.tsx:605,652`):** Subscribe kênh `'staff-pos-orders'` (`postgres_changes` bảng `pos_orders`) + **polling dự phòng mỗi 15 giây**. Không phát hiện đăng ký trùng trong file được dùng, nhưng có bản thừa `kitchen/components/KitchenDisplay.tsx` dùng trùng tên kênh `'staff-pos-orders'`.
- **Hộp thư QR (`src/app/(dashboard)/pos/components/QROrderInbox.tsx:155-242`):** Subscribe kênh `'staff-pos-qr-orders'` (có dọn kênh trùng trước khi mở ở dòng `158-163`, nghe cả `broadcast` + `postgres_changes`) + **polling dự phòng mỗi 4 giây**.
- **Trang khách (`src/app/order/status/page.tsx:106,112`):** Subscribe `qr-order:<token>` + **polling dự phòng mỗi 8 giây**.
- **Lỗi/xung đột kênh khác:** `GlobalPosSyncProvider.tsx:463,477` lệch tên kênh/sự kiện với `sepay-webhook.ts:167` và `usePOS.ts:675`; `orders/route.ts:241` gọi `send()` mà không `subscribe()`; 4 API broadcast bị treo vô hạn nếu Realtime rớt (R-07, R-09).

### Câu 5: Kiểm toán bảo mật toàn bộ 37 API routes
*(Ghi chú: `src/middleware.ts:13-21` bỏ qua toàn bộ `/api/*`; Google Drive chạy hoàn toàn phía client qua `src/utils/googleDriveUtils.ts`, không có API route riêng).*

| Nhóm | Endpoint | Method | Xác thực (`getAuthenticatedStaff` / Khác) | Phân quyền RBAC | Đánh giá |
|---|---|---|---|---|---|
| **KDS** | `/api/kitchen/orders` *(Pages)* | `GET` | Có (`getAuthenticatedStaff`) | Không | Cần đăng nhập nhân viên |
| **KDS** | `/api/kitchen/update-order` *(Pages)* | `POST` | Có (`getAuthenticatedStaff`) | Không | Bị lỗi treo broadcast (R-07) |
| **KDS** | `/api/kitchen/clear-stale` *(Pages)* | `POST` | Có (`getAuthenticatedStaff`) | **Không** | Nhân viên thường có thể dọn đơn bếp |
| **KDS** | `/api/kitchen/new-order` *(Pages)* | `ALL` | Không (Endpoint đã đóng `410`) | - | Đã nghỉ hưu (`410`) |
| **Kho / DB / Backup** | `/api/db` | `GET` | **KHÔNG** | **KHÔNG** | **Lỗ hổng P0:** Ai cũng đọc được 11 bảng |
| **Kho / DB / Backup** | `/api/db` | `POST` | Có (`getAuthenticatedStaff`) | Chỉ `DSNV`, `HOADON delete` | **Lỗ hổng:** Chưa chặn `HOADON update` sang `'Đã hủy'`, chưa bảo vệ bảng Kho/BOM |
| **Kho / DB / Backup** | `/api/db/manage` | `POST` | Có (`getAuthenticatedStaff`) | Có (`isAdmin`) | An toàn (chỉ Admin) |
| **Kho / DB / Backup** | `/api/backup/export` | `GET` | Có (`getAuthenticatedStaff`) | Có (`Admin`/`Quản lý`) | An toàn |
| **Kho / DB / Backup** | `/api/backup/restore` | `POST` | Có (`getAuthenticatedStaff`) | Có (`isAdmin`) | An toàn |
| **Thanh toán** | `/api/payment/sepay-webhook` *(Pages)* | `POST` | Chỉ kiểm tra nếu có `SEPAY_API_KEY` | - | **Lỗ hổng P0:** Fail-open khi thiếu env key; chưa lọc `unpaid` |
| **Print Bridge** | `/api/print/dispatch` | `GET` | **KHÔNG** | **KHÔNG** | **Lỗ hổng:** `?claim=1` đọc & xóa hàng đợi in công khai |
| **Print Bridge** | `/api/print/dispatch` | `PUT`, `POST` | Có (`getAuthenticatedStaff`) | Không | Cần đăng nhập |
| **Auth** | `/api/auth/create-user` | `POST` | **KHÔNG** | **KHÔNG** | **Lỗ hổng P0:** Tự do tạo tài khoản `Admin` |
| **Auth** | `/api/auth/change-password` | `POST` | Check `currentPassword` (không check cookie) | Không | Thiếu rate-limit / session check |
| **Auth** | `/api/auth/forgot-password` | `POST` | Có token/email flow | - | Cần xác minh thêm khi rà soát |
| **Auth** | `/api/auth/session` | `GET,POST,PUT,DELETE` | Quản lý session cookie | - | Endpoint phiên đăng nhập |
| **POS & Orders** | `/api/pos/checkout` | `POST` | Có (`getAuthenticatedStaff`) | Không | Thiếu idempotency đa máy (R-02) & RPC lệch trạng thái (R-01) |
| **POS & Orders** | `/api/pos/transfer-table` | `POST` | Có (`getAuthenticatedStaff`) | Không | Thiếu `table_name` & `getSafeStaffUuid` (R-05) |
| **POS & Orders** | `/api/pos/cart-draft` | `GET,POST,PUT,DELETE` | Có (`getAuthenticatedStaff`) | Không | An toàn |
| **POS & Orders** | `/api/pos/orders` | `GET,DELETE` | Có (`getAuthenticatedStaff`) | Không | An toàn |
| **POS & Orders** | `/api/pos/orders/decision` | `POST` | Có (`getAuthenticatedStaff`) | Không | Lệch key `app_settings` (R-08), treo broadcast (R-07) |
| **POS & Orders** | `/api/orders` | `POST,GET,PATCH` | `POS_COUNTER`/`PATCH`: Có; `QR_TABLE`/`GET`: Công khai theo token/rate-limit | Không | Lỗi khóa `PATCH` (R-11), treo broadcast (R-07) |
| **POS & Orders** | `/api/orders/cancel` | `POST` | Công khai theo `trackingToken` (>=32 ký tự) | - | Treo broadcast (R-07) |
| **QR Public** | `/api/customer-order` (`POST`), `service-call` (`POST`), `table-cart` (`GET`), `validate-table` (`GET`) | Public | Theo `tableId`/`qrToken` | - | Phục vụ khách tại bàn |
| **AI & Support** | `/api/ai/chat`, `audit`, `faq`, `rag`, `settings` | Mix | Có (`getAuthenticatedStaff`) | Có (`getStaffRole`) | An toàn |
| **AI & Support** | `/api/ai/product-creator`, `inventory-helper` | `POST` | Có (`getAuthenticatedStaff`) | Không | Cần xem xét giới hạn Quản lý/Admin |
| **AI & Support** | `/api/ai/customer-chat` | `POST` | Public (rate-limit 15 req/phút/IP) | - | Chatbot khách QR |
| **AI & Support** | `/api/support/classify`, `feedback` | `POST,GET,PATCH` | Có (`getAuthenticatedStaff`) | `feedback` `GET/PATCH` có RBAC | Thuộc cụm Diagnostics đề xuất tắt |
| **Khác** | `/api/settings/features` | `GET,POST,PUT` | `GET`: Public/Staff; `POST/PUT`: Có | Có (`Admin`) | Ghi đè mặc định từ DB |
| **Khác** | `/api/image-proxy` | `GET` | Không | - | Proxy ảnh public |

### Câu 6: Feature Flags (DB/localStorage override & hiệu lực đổi default)
- Cờ được lưu tại bảng Supabase `app_settings` dưới key `'system_features_config'` (`src/app/api/settings/features/route.ts:14`) và bản sao tại `localStorage['h2_system_features_config']` (`src/lib/settings/featureFlags.ts:41`).
- `useFeatureFlags.ts:15,22-29` nạp từ `localStorage` trước, sau đó `GET /api/settings/features` trả về cấu hình từ DB qua `normalizeFeatureConfig`. Vì `normalizeFeatureConfig` ưu tiên giá trị `boolean` đã lưu trong payload DB/localStorage (`featureFlags.ts:175-180`), **việc chỉ sửa `DEFAULT_FEATURE_CONFIG` trong code sẽ KHÔNG có hiệu lực** nếu DB hoặc trình duyệt đã từng lưu bản ghi trước đó (ví dụ `enforce_single_device_session: true`).
- Lỗi bổ sung: `src/app/api/pos/orders/decision/route.ts:68` đọc nhầm key `'h2_system_features_config'` thay vì `'system_features_config'`.
- **Trạng thái dữ liệu thực tế trong bảng `app_settings` trên DB Staging:** **Chưa chứng minh** (Phase A không thực hiện truy vấn dữ liệu bảng DB trực tiếp).

### Câu 7: Hiện trạng Test Suite & Độ bao phủ KDS, Kho, BOM
- **Kết quả chạy thực tế `npx vitest run`:** `46/46` tệp pass, `343/343` ca pass (`0` đỏ, `0` skip).
- **Các tệp test có liên quan tới KDS, Kho, BOM:**
  - `tests/unit/kitchen-cleanup.test.ts` (3 ca — KDS)
  - `tests/unit/phase-4-labels-kitchen-vat.test.ts` (7 ca — KDS/VAT/Labels)
  - `tests/unit/phase-12-pos-tables-upgrade.test.ts` (7 ca — KDS status/bàn)
  - `tests/unit/patch-0-2210-order-sync-gacha.test.ts` (7 ca — order sync)
  - `tests/unit/patch-0-2710-features.test.ts` (9 ca — Kho/BOM/Báo cáo)
  - `tests/unit/phase-6-system-polish.test.ts` (10 ca — tracker/UI)
  - `tests/unit/phase-8-9-10-enhancements.test.ts` (11 ca — Kho/ERP)
  - `tests/eval/ai-agent-benchmark.test.ts` (31 ca — benchmark AI)
  - `tests/e2e/h2milktea-e2e.spec.ts` (Playwright E2E — chưa chạy qua Vitest).
- **Khoảng trống bao phủ quan trọng:** Chưa có test chứng minh 2 máy thanh toán đồng thời (R-02), chưa có test RPC `pos_pay_order` đặt `order_status='completed'` (R-01), chưa có test hủy hóa đơn hoàn kho BOM (R-03), chưa có test chuyển bàn cập nhật `table_name` KDS (R-05), chưa có test đối chiếu `src/app/**/page.tsx` với `middleware.ts validRoutes`.

### Câu 8: Tổng hợp 65 lỗi TypeScript & 12 vị trí `router.push('/login')`
- **65 lỗi TypeScript (`npx tsc --noEmit`) phân bổ theo file:**
  - `tests/` & `scripts/`: **27 lỗi** (`ai-features.test.ts`: 18, `phase-7-pos-sync-and-modals.test.ts`: 4, `phase-8-9-10-enhancements.test.ts`: 1, `print-bridge-and-global-sync.test.ts`: 1, `ai-agent-benchmark.test.ts`: 1, `patch-0-2710-features.test.ts`: 1, `scripts/test-multi-device-sync.ts`: 1).
  - `src/` (nhóm cần xử lý trong Phase B): **38 lỗi**:
    - `src/app/(dashboard)/receipt-settings/page.tsx`: 10
    - `src/app/(dashboard)/menu/nguyenlieu/components/MaterialInventoryStats.tsx`: 3
    - `src/app/(dashboard)/inventory/suppliers/hooks/useSuppliers.ts`: 3
    - `src/app/(dashboard)/inventory/forecast/page.tsx`: 3
    - `src/app/(dashboard)/inventory/forecast/hooks/useForecast.ts`: 2
    - `src/app/(dashboard)/notifications/page.tsx`: 2
    - `src/app/(dashboard)/tables/page.tsx`: 2
    - `src/app/api/ai/chat/route.ts`: 2
    - `src/app/api/db/manage/route.ts`: 2
    - `src/app/api/backup/restore/route.ts`: 1
    - `src/app/(dashboard)/khachhang/page.tsx`: 1
    - `src/app/(dashboard)/menu/cauhinhnguyenlieu/page.tsx`: 1
    - `src/app/(dashboard)/inventory/stocktake/page.tsx`: 1
    - `src/app/(dashboard)/nhanvien/repositories/employeeRepository.ts`: 1 (import thiếu `@/utils/apiService`)
    - `src/app/(dashboard)/pos/hooks/useSharedCartDraft.ts`: 1
    - `src/app/(dashboard)/products/hooks/useProducts.ts`: 1
    - `src/app/(dashboard)/pos/components/CustomerSelectModal.tsx`: 1
    - `src/app/(dashboard)/pos/hooks/usePOS.ts`: 1
- **12 vị trí gọi sai `router.push('/login')` (route đúng là `/`):**
  1. `src/app/(dashboard)/inventory/forecast/page.tsx:57`
  2. `src/app/(dashboard)/inventory/stocktake/page.tsx:78`
  3. `src/app/(dashboard)/inventory/suppliers/page.tsx:74`
  4. `src/app/(dashboard)/inventory/transactions/page.tsx:87`
  5. `src/app/(dashboard)/khachhang/page.tsx:115`
  6. `src/app/(dashboard)/menu/cauhinhnguyenlieu/page.tsx:62`
  7. `src/app/(dashboard)/menu/nguyenlieu/page.tsx:59`
  8. `src/app/(dashboard)/menu/products/page.tsx:78`
  9. `src/app/(dashboard)/nhanvien/page.tsx:52`
  10. `src/app/(dashboard)/orders/page.tsx:151`
  11. `src/app/(dashboard)/profile/page.tsx:265`
  12. `src/app/(dashboard)/tables/page.tsx:93`

---

## 4. Đối chiếu 12 hạng mục phụ với Báo cáo Thực tập V3 & Đề xuất cho GATE A

*(Nếu chọn **Tắt** một hạng mục ở bảng dưới, Phase B sẽ vừa ẩn UI/route vừa **chặn API phía server trả `404`** theo đúng quy tắc của bạn).*

| # | Hạng mục | Có trong Báo cáo V3? | Bằng chứng cụ thể trong V3 (`6. ... V3.docx`) | Đề xuất xử lý cho `stable` (Chờ bạn chốt) | API cần chặn `404` nếu Tắt |
|---|---|---|---|---|---|
| 1 | **SePay Webhook** | **Có (9 lần + VietQR 27 lần)** | Mục 3.4.5, Hình 4.7, Hình 4.21, unit test `sepay-webhook` | **Giữ** (vá fail-closed `SEPAY_API_KEY` + lọc `unpaid` + đồng bộ kênh broadcast) — hoặc **Tắt cờ server** nếu chỉ demo VietQR tĩnh | `POST /api/payment/sepay-webhook` |
| 2 | **PayOS** | **Có lý thuyết (8 lần), 0 API code** | Mục 3.4.5; `package.json` có `@payos/node` nhưng không dùng trong `src/` | Không cần thêm code; ghi chú chỉnh câu chữ báo cáo V3 khớp thực tế (dùng VietQR + SePay) | *(Không có API route)* |
| 3 | **Print Bridge & `/receipt-settings`** | **In nhiệt K80 & mẫu in: Có (22 lần, Hình 4.29)** | Hình 4.29 chụp giao diện Cài đặt mẫu in nhiệt & tem ly | **Giữ `/receipt-settings`** (vá 10 lỗi TS) + in trình duyệt; **Tắt Print Bridge từ xa** bằng cờ server để tránh lỗi LAN/USB khi demo | `/api/print/dispatch` |
| 4 | **Google Drive** | **Không (0 lần)** | Không xuất hiện trong V3 | **Ẩn** khỏi Header và giao diện sao lưu | *(Client `googleDriveUtils.ts`, không có API route)* |
| 5 | **Offline Sync (`pos_offline_queue`)** | **Có ở Hướng phát triển (3 lần)** | V3 ghi ở mục "Hướng phát triển tương lai" + tên test | **Tắt bằng cờ phía server** (`pos_offline_queue = false`) | Cưỡng chế qua `/api/settings/features` |
| 6 | **AI Support Diagnostics** | **Không (0 lần)** | Không xuất hiện trong V3 | **Tắt bằng cờ phía server & ẩn UI** trong `GlobalAssistant` + `settings/ai` | `/api/support/classify`, `/api/support/feedback` |
| 7 | **4 báo cáo phụ (`products`, `staff`, `customers`, `comprehensive`)** | **Có liệt kê menu (1 lần)** | Đoạn liệt kê menu Sidebar có `Báo cáo nhân viên`, `Báo cáo món bán chạy`... | **Giữ** (cả 4 trang đều 0 lỗi TS, chạy cùng `useReportData.ts`) hoặc **Ẩn bớt `comprehensive`/`products`** nếu muốn menu gọn | *(Dùng chung `/api/db`)* |
| 8 | **`/settingdata`** | **Có trong danh sách menu V3** | Liệt kê mục `Cài đặt data` trong sidebar V3 | **Ẩn** (để tránh rủi ro lỡ tay xóa DB & phụ thuộc Google Drive) hoặc **Giữ bản rút gọn** ẩn Google Drive + khóa nút xóa | `/api/backup/export`, `/api/backup/restore`, `/api/db/manage` *(nếu ẩn hẳn)* |
| 9 | **`/notifications`** | **Không (0 lần)** | Không xuất hiện trong V3 | **Ẩn trang `/notifications`** (vá 2 lỗi TS nếu giữ, hoặc ẩn trang và giữ chuông dropdown nhỏ trên Header cho đơn QR) | *(Client `notificationStore`)* |
| 10 | **`/user-guide`** | **Có (10 lần, Hình 4.31)** | Hình 4.31 chụp giao diện Cẩm nang Hướng dẫn sử dụng | **Giữ** (đối chiếu cập nhật chữ mô tả cho khớp các cờ bật/tắt của `stable`) | *(Không có API riêng)* |
| 11 | **6 route ma trong `middleware.ts`** | **Không** | Không tồn tại `page.tsx` trong `src/app/` | **Gỡ khỏi `validRoutes`** (trả 404 sạch) | *(Page routes)* |
| 12 | **Single Device Session (`enforce_single_device_session`)** | **Không (0 lần)** | Không xuất hiện trong V3 | **Tắt & cưỡng chế `false` phía server** trên `stable` (tránh tự đăng xuất nhau khi mở nhiều máy demo) | Cưỡng chế qua `/api/settings/features` |

---

*Hết báo cáo PHASE A — Dừng tại **GATE A** chờ bạn duyệt các rủi ro cần sửa và quyết định cho 12 hạng mục phụ trên trước khi gõ `GO PHASE B`.*

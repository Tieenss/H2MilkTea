# 🗺️ Bản Đồ Codebase H2MilkTea (`CODEBASE_MAP.md`)

> Tài liệu này giúp lập trình viên tìm đúng file chỉ trong 10 giây, hiểu cách code được phân tầng (kể cả phần do AI viết) và biết chính xác ranh giới giữa giao diện, logic nghiệp vụ, API và dữ liệu.

---

## 1. Cấu trúc Toàn Dự án (Root)

```text
H2MilkTea/
├── src/                    # Toàn bộ mã nguồn Next.js (App Router + Pages API)
├── tests/                  # Kiểm thử tự động: unit/, eval/, e2e/
├── scripts/                # Script vận hành: check-env, verify, eval, db/, print-bridge/
├── supabase/               # SQL migrations, rollbacks và staging schema init
├── docs/                   # Toàn bộ tài liệu dự án (xem mục lục tại docs/README.md)
├── eval/                   # Bộ dữ liệu benchmark AI (dev.jsonl, test.jsonl, eval-results.csv)
├── backups/                # Ảnh chụp backup DB & legacy-snapshots (đã gitignore)
├── public/                 # Static assets (logo, icons, manifest)
├── CODEBASE_MAP.md         # <-- File bạn đang đọc (bản đồ tra cứu code cho dev)
├── GEMINI.md               # Quy ước làm việc & kỷ luật kỹ thuật cho AI Agent
└── README.md               # Giới thiệu tổng quan, tech stack và hướng dẫn chạy
```

---

## 2. Cấu trúc bên trong `src/`

```text
src/
├── middleware.ts           # Chặn & điều hướng route / phân quyền / session cơ bản
├── app/                    # Next.js App Router (Pages + REST API Routes)
│   ├── (dashboard)/        # Các màn hình quản trị & thu ngân sau đăng nhập
│   ├── order/              # Giao diện Khách hàng tự đặt món qua QR tại bàn (/order)
│   ├── api/                # Next.js App Router API endpoints (/api/*)
│   ├── login/, register/   # Đăng nhập & Đăng ký tài khoản
│   ├── layout.tsx          # Root layout + ToastProvider + AppearanceProvider
│   └── page.tsx            # Trang chủ / LandingPage
│
├── pages/api/              # 5 API route theo chuẩn Pages Router (giữ tương thích)
│   ├── kitchen/            # clear-stale, new-order, orders, update-order
│   └── payment/            # sepay-webhook.ts (Webhook tự động đối soát SePay)
│
├── components/             # UI Components dùng chung toàn ứng dụng (đã chia nhóm)
│   ├── ui/                 # Primitive UI (Radix / shadcn: button, dialog, table...)
│   ├── providers/          # AppearanceProvider, GlobalPosSyncProvider, ModuleRouteGuard, ToastProvider
│   ├── assistant/          # GlobalAssistant, AssistantChatHeader, disambiguationHelper, types, SupportActionCard, QABugReporter
│   ├── printing/           # LabelPreview, LabelSettingsTab, PrintBridgeSettingsCard, ReceiptPreview
│   ├── reports/            # ExportDropdownButton, ReportFilters, ReportKPICards, TodayOrders*
│   ├── sync/               # ClearCacheProgressModal, GoogleDriveSync, SyncStatusCard
│   ├── settings/           # VatAndKitchenSettingsTab
│   ├── charts/             # ClientCharts
│   ├── landing/            # LandingPage
│   ├── navigation/         # GroupHubView
│   └── common/             # ThemeIcon
│
├── lib/                    # Logic nghiệp vụ & domain chuyên sâu (Client + Server)
│   ├── ai/                 # Rule engine, RAG, ERP tools, auditLogger, pipeline, security
│   ├── auth/               # RBAC phân quyền theo route & role (rbac.ts)
│   ├── cart/               # Gộp giỏ hàng đa thiết bị (mergeCart.ts)
│   ├── inventory/          # BOM định mức nguyên liệu & định giá kho (bomHelpers, stockValuation)
│   ├── offline/            # Hàng đợi đồng bộ ngoại tuyến (offlineSyncQueue.ts)
│   ├── pos/                # Command bus cho Trợ lý AI điều khiển POS (commandBus.ts)
│   ├── printing/           # In tem & giao tiếp Trạm in cục bộ (labelPrint, printBridgeClient)
│   ├── qr/                 # Ký/xác thực HMAC token QR bàn (token.ts)
│   ├── settings/           # Feature flags & cấu hình hệ thống (appearance, label, receipt, vat)
│   ├── supabase/           # Supabase client/server, UUID helper, đồng bộ mật khẩu
│   ├── themes/             # Registry theme & bộ icon (registry, iconPacks)
│   └── *.ts                # formatters, logger, navigation, qa-bug-reporter, tableResolver, utils
│
├── utils/                  # Tiện ích dùng chung & facade dữ liệu cũ
│   ├── authUtils.ts        # Facade trung tâm: auth local/cloud, CRUD bảng dữ liệu, import/export
│   ├── auth/               # Modules tách từ authUtils: types.ts, dateHelpers.ts, importExport.ts
│   ├── dateUtils.ts, exportUtils.ts, imageUtils.ts, invoiceId.ts, numberValidation.ts...
│   └── notificationStore.ts, featureTracker.ts, googleDriveUtils.ts, jsonFileManager.ts
│
├── hooks/                  # React Hooks dùng chung nhiều module
│   ├── useDraggableFloatingBubble.ts
│   ├── useReceiptSettings.ts
│   ├── useReportData.ts
│   ├── useSingleActiveSession.ts
│   └── useTablePresence.ts
│
├── context/                # React Context toàn cục (ThemeContext, TodayOrdersContext)
├── config/                 # Cấu hình route, env, Google Drive (config.ts, environment.ts...)
├── types/                  # TypeScript types dùng chung (labelSettings.ts)
└── data/                   # 14 file JSON fallback / kiến thức AI & công thức chuẩn
```

---

## 3. Bảng Tra Cứu Nhanh: "Muốn sửa tính năng X → Mở đúng file nào?"

| Tính năng / Nghiệp vụ | Giao diện & Hook (`app/` / `components/`) | Logic & API (`lib/` / `api/`) |
|---|---|---|
| **Bán hàng tại quầy (POS)** | `src/app/(dashboard)/pos/page.tsx`<br>`src/app/(dashboard)/pos/hooks/usePOS.ts` (+ `usePosModalState.ts`)<br>`src/app/(dashboard)/pos/utils/{posHelpers,posSounds}.ts`<br>`src/app/(dashboard)/pos/components/CartSidebar.tsx`<br>`src/app/(dashboard)/pos/components/CheckoutModal.tsx` | `src/app/api/pos/checkout/route.ts`<br>`src/app/api/pos/cart-draft/route.ts`<br>`src/app/api/pos/transfer-table/route.ts`<br>`src/lib/cart/mergeCart.ts`<br>`src/lib/offline/offlineSyncQueue.ts` |
| **Màn hình Bếp (KDS)** | `src/app/(dashboard)/kitchen/page.tsx`<br>`src/app/(dashboard)/kitchen/components/KitchenDisplay.tsx` | `src/pages/api/kitchen/orders.ts`<br>`src/pages/api/kitchen/new-order.ts`<br>`src/pages/api/kitchen/update-order.ts`<br>`src/pages/api/kitchen/clear-stale.ts` |
| **Khách đặt món QR (`/order`)** | `src/app/order/page.tsx`, `menu/page.tsx`, `cart/page.tsx`, `status/page.tsx`<br>`src/app/order/context/CartContext.tsx`<br>`src/app/order/components/CustomerChatbot.tsx` | `src/app/api/customer-order/route.ts`<br>`src/app/api/customer-order/validate-table/route.ts`<br>`src/app/api/customer-order/table-cart/route.ts`<br>`src/app/api/pos/orders/decision/route.ts`<br>`src/lib/qr/token.ts` |
| **Thanh toán & SePay Webhook** | `src/app/(dashboard)/pos/components/CheckoutModal.tsx`<br>`src/app/(dashboard)/pos/components/QRBankSelector.tsx` | `src/pages/api/payment/sepay-webhook.ts`<br>`src/app/api/pos/checkout/route.ts` |
| **Thực đơn, Nguyên liệu & BOM** | `src/app/(dashboard)/menu/products/`<br>`src/app/(dashboard)/menu/nguyenlieu/`<br>`src/app/(dashboard)/menu/cauhinhnguyenlieu/`<br>*(Route `/products` re-export từ `/menu/products`)* | `src/lib/inventory/bomHelpers.ts`<br>`src/app/api/ai/product-creator/route.ts`<br>`src/app/api/ai/inventory-helper/route.ts` |
| **Kho, Kiểm kê, NCC, Dự báo** | `src/app/(dashboard)/inventory/transactions/`<br>`src/app/(dashboard)/inventory/stocktake/`<br>`src/app/(dashboard)/inventory/suppliers/`<br>`src/app/(dashboard)/inventory/forecast/` | `src/lib/inventory/stockValuation.ts`<br>`src/app/api/db/route.ts` |
| **Hóa đơn & Đơn hàng** | `src/app/(dashboard)/orders/` | `src/app/api/orders/route.ts`, `cancel/route.ts`<br>`src/app/api/pos/invoices/cancel/route.ts`<br>`src/utils/invoiceId.ts` |
| **Báo cáo & Thống kê** | `src/app/(dashboard)/reports/*`<br>`src/components/reports/*` | `src/hooks/useReportData.ts`<br>`src/utils/exportUtils.ts` |
| **Khách hàng & Nhân viên** | `src/app/(dashboard)/khachhang/`<br>`src/app/(dashboard)/nhanvien/`<br>`src/app/(dashboard)/profile/page.tsx` | `src/app/(dashboard)/nhanvien/repositories/employeeRepository.ts`<br>`src/utils/authUtils.ts` |
| **Đăng nhập, Phiên & Phân quyền** | `src/app/login/page.tsx`, `src/app/register/page.tsx`<br>`src/components/providers/ModuleRouteGuard.tsx` | `src/middleware.ts`<br>`src/lib/auth/rbac.ts`<br>`src/app/api/auth/*`<br>`src/hooks/useSingleActiveSession.ts` |
| **Trợ lý AI & RAG Knowledge** | `src/components/assistant/GlobalAssistant.tsx`<br>`src/components/assistant/{AssistantChatHeader,disambiguationHelper,types}`<br>`src/app/(dashboard)/pos/components/POSAssistant.tsx`<br>`src/app/(dashboard)/settings/ai/` | `src/lib/ai/pipeline.ts`, `ruleEngine.ts`, `ragEngine.ts`, `erpTools.ts`, `security.ts`, `aliases.ts`<br>`src/lib/pos/commandBus.ts`<br>`src/app/api/ai/*` |
| **In hóa đơn & In tem ly** | `src/app/(dashboard)/receipt-settings/page.tsx`<br>`src/components/printing/*` | `src/lib/printing/labelPrint.ts`<br>`src/lib/printing/printBridgeClient.ts`<br>`src/lib/settings/{label,receipt,vat}Settings.ts`<br>`src/app/api/print/dispatch/route.ts`<br>`scripts/print-bridge/h2-print-bridge.mjs` |
| **Cài đặt, Feature Flags, Backup** | `src/app/(dashboard)/settings/*`<br>`src/app/(dashboard)/settingdata/page.tsx`<br>`src/components/sync/*` | `src/lib/settings/featureFlags.ts`<br>`src/lib/settings/serverFeatureFlags.ts`<br>`src/app/api/settings/features/route.ts`<br>`src/app/api/backup/{export,restore}/route.ts` |
| **QA Bug Reporter & Tự kiểm thử** | `src/components/assistant/QABugReporter.tsx` | `src/lib/qa-bug-reporter.ts`<br>`scripts/generate-qa-docs.ts` |

---

## 4. Kiến trúc & Luồng Dữ liệu Chính

```text
  [UI Page / Component]
          │
          ▼
   [Feature Hook]          (vd: usePOS, useCart, useSharedCartDraft, useTables)
          │
          ├──► Đọc/ghi bảng CRUD qua `AuthUtils.apiRequest` ──► POST/GET /api/db ──► Supabase
          │
          └──► Nghiệp vụ ACID / Bảo mật ──────────────────► /api/pos/*, /api/orders/*, /api/customer-order/*
                                                                      │
                                                                      ▼
                                                             Supabase RPC / Postgres
```

### Quy ước phân tách trong `src/`
1. **Route-local module (`src/app/(dashboard)/<feature>/`)**: UI components, hooks, types và helpers chỉ dùng riêng cho màn hình đó nằm ngay trong `{components, hooks, types, utils}` của feature.
2. **Shared domain logic (`src/lib/<domain>/`)**: Logic dùng chung nhiều màn hình hoặc chạy trên server, chia theo domain (`ai`, `auth`, `cart`, `inventory`, `offline`, `pos`, `printing`, `qr`, `settings`, `supabase`, `themes`).
3. **Shared UI (`src/components/<group>/`)**: Components tái sử dụng giữa nhiều route (`providers`, `assistant`, `printing`, `reports`, `sync`, `settings`, `common`, `ui`).
4. **General utilities (`src/utils/`)**: Tiện ích thuần (`dateUtils`, `exportUtils`, `imageUtils`, `numberValidation`, `invoiceId`) và legacy facade `authUtils.ts`.
5. **Tại sao vẫn có `src/pages/api/`?**: 5 file trong `src/pages/api/` (`kitchen/*` và `payment/sepay-webhook.ts`) được giữ nguyên ở Pages Router để đảm bảo tương thích với các bài test regression và webhook/KDS contract hiện có, không trùng đường dẫn với `src/app/api/`.

---

## 5. Bản đồ các File Lớn (Hotspots — Đọc theo vùng)

Một số file được AI mở rộng qua nhiều giai đoạn nên có kích thước lớn (>1.000 dòng). Khi cần sửa, bạn có thể nhảy thẳng tới vùng tương ứng thay vì đọc từ đầu tới cuối:

| File | Dòng | Vai trò & các phần chính bên trong |
|---|---:|---|
| `src/utils/authUtils.ts` | ~2.475 | Class `AuthUtils`: facade auth local/cloud, CRUD bảng (`apiRequest`), đồng bộ cache & health check (đã tách `types`, `dateHelpers`, `importExport` sang `src/utils/auth/`) |
| `src/lib/qa-bug-reporter.ts` | ~2.746 | Danh mục `MASTER_QA_TEST_CASES`, `MASTER_AUTO_TEST_SUITES`, ánh xạ route (`ROUTE_ALIAS_MAP`) và công cụ xuất prompt QA |
| `src/components/assistant/GlobalAssistant.tsx` | ~2.222 | Bong bóng chat AI nổi toàn app: quản lý phiên chat, xem trước diff giỏ hàng, xác nhận lệnh POS (đã tách `AssistantChatHeader`, `disambiguationHelper`, `types`) |
| `src/app/(dashboard)/settingdata/page.tsx` | ~2.163 | Trung tâm quản trị dữ liệu: kiểm tra sức khỏe DB, import/export JSON/Excel/CSV, xóa chọn lọc, đồng bộ Google Drive |
| `src/app/(dashboard)/kitchen/components/KitchenDisplay.tsx` | ~1.993 | Màn hình pha chế KDS: nhận đơn từ API & local storage, công thức chuẩn/BOM modal, trạng thái món, dọn đơn tồn |
| `src/app/(dashboard)/pos/hooks/usePOS.ts` | ~1.654 | Hook điều phối toàn bộ POS: giỏ hàng, autosave draft, xử lý xung đột, thanh toán & QR inbox (đã tách `posSounds`, `posHelpers`, `usePosModalState`) |
| `src/lib/ai/erpTools.ts` | ~1.674 | Bộ truy vấn dữ liệu ERP live cho AI (doanh thu, tồn kho, top bán chạy, kiểm quyền theo role) |
| `src/app/(dashboard)/pos/components/CheckoutModal.tsx` | ~1.491 | Hộp thoại thanh toán: chọn phương thức, tính giảm giá/tiền thừa, sinh mã VietQR động và theo dõi trạng thái thanh toán |
| `src/lib/ai/ruleEngine.ts` | ~1.406 | Bộ phân tích câu lệnh tiếng Việt siêu nhanh (<1ms): tách món, size, đường/đá, topping, mở/chuyển bàn không cần gọi LLM |
| `src/app/(dashboard)/pos/page.tsx` | ~1.405 | Trang POS chính: ghép nối `usePOS`, dynamic modal, lắng nghe `pos/commandBus` từ AI và phím tắt quầy thu ngân |

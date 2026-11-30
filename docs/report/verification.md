# Kết quả đối chiếu báo cáo với mã nguồn (Verification — Phase 0)

> Ngày kiểm chứng: 2026-11-27 · Nhánh: `docs/report-v4` · Commit: `afadab4`  
> Môi trường DB kiểm chứng: STAGING (`qhvgvoisewsssoouuinq`, xác nhận qua `node scripts/check-env.mjs`).

---

## Tóm tắt nhanh V1–V12

| Mã | Hạng mục | Báo cáo V3 ghi | Thực tế kiểm chứng | Kết luận |
|---|---|---|---|---|
| V1 | Unit/Integration Test (`npm test`) | 39 tệp / 283 ca (cũng có chỗ ghi 37 tệp / 266 ca) | **41 tệp / 293 ca** (`vitest run`, 100% pass ngày 2026-11-27) | **Sai (lỗi thời)** |
| V2 | Playwright E2E | "xác nhận hiện diện" | `tests/e2e/h2milktea-e2e.spec.ts` chỉ khai báo 6 metadata `PW-E2E-01..06`; `scripts/run-e2e-test.mjs` trỏ cứng `https://h2milktea.vercel.app` (production) nên không chạy | **Chưa kiểm chứng trên STAGING/Local** |
| V3 | `eval/ai/test.jsonl` | 100% (55/55) | **55/55 (100,0%)** khi chạy `npm run eval:ai`, nhưng `source: synthetic` (100% tự soạn) và chỉ chạy tầng local (Guardrail + Rule + regex QA), không gọi Gemini | **Đúng về con số, Sai về diễn giải phạm vi** |
| V4 | Script đo độ trễ | 0,29 ms | `scripts/measure-latency.ts` tồn tại, chạy được (200 mẫu: 20 câu × 10 vòng, chỉ tầng local). Lần chạy 2026-11-27: Min `0 ms`, Avg `0,5 ms`, p50 `0,42 ms`, p95 `1,39 ms`, Max `1,82 ms` | **Đúng về cơ chế, số đo thay đổi theo máy** |
| V5 | Tỷ lệ Tầng 1 (`ai_audit_logs`) | > 85% | Trên STAGING `ai_audit_logs` chỉ có **2 bản ghi**, cả 2 đều `source = 'rule'` (100%, n = 2) | **Chưa đủ cỡ mẫu thực tế** |
| V6 | Cờ `FEATURE_QR_TOKEN` | Bật khi cấu hình `FEATURE_QR_TOKEN` | `.env.example` đặt `FEATURE_QR_TOKEN=false`; `src/app/api/orders/route.ts:81` kiểm tra `=== 'true'` | **Đúng (mặc định tắt)** |
| V7 | Rate limit 5 đơn/phút/IP+bàn | 5 đơn/phút/IP+bàn | `src/lib/qr/token.ts:6-8` dùng `Map` trong bộ nhớ tiến trình Node.js (`MAX_REQUESTS_PER_WINDOW = 5`) → không bền giữa các instance serverless | **Đúng ngưỡng, hạn chế kiến trúc serverless** |
| V8 | API routes & phân quyền | 26 API route | Thực tế có **35 route** (30 ở `src/app/api/`, 5 ở `src/pages/api/`). `src/middleware.ts:13-21` bỏ qua `/api/*`. Một số route nhạy cảm thiếu kiểm tra auth | **Sai số lượng & thiếu lỗ hổng trong bảng cũ** |
| V9 | Bảng `DSNV` cột `password` | Mô tả có cột `password`, "ẩn khi GET /api/db" | `staging_schema_init.sql:35` có cột `"password" text`; `create-user`, `change-password`, `forgot-password` lưu plaintext vào `DSNV.password` song song Supabase Auth | **Đúng mô tả tồn tại cột, là lỗ hổng bảo mật cần nêu ở hạn chế** |
| V10 | Số sản phẩm / danh mục | Ghi cả 53 và 139 | Seed `src/data/DMHH.json` và STAGING `DMHH` đều có **53 món / 11 nhóm** (`DSBAN` có **24 bàn**) | **Sai ở chỗ ghi 139** |
| V11 | Vòng đời đơn `pos_orders` | 7 `order_status`, 4 `kitchen_status` | Khớp `202610180005_qr_order_lifecycle.sql` (7 `order_status`) và `202610140001_pos_orders.sql` (4 `kitchen_status`) | **Đúng** |
| V12 | Đối chiếu Bảng 4.7–4.21 | 15 bảng vật lý | Tên 15 bảng và số bản ghi seed khớp; **sai lệch nhiều kiểu dữ liệu** (`jsonb` ghi thành `TEXT`, `_RowNumber` kiểu `text` ghi thành `INTEGER`) và một số `NOT NULL`/`FK` không có trong SQL | **Sai chi tiết kiểu/ràng buộc** |

---

## Chi tiết bằng chứng từng mục

### V1. Kiểm thử tự động (`npm test`)
- **Lệnh chạy:** `npm test -- --reporter=verbose` (2026-11-27, nhánh `docs/report-v4`, commit `afadab4`).
- **Kết quả:** `Test Files 41 passed (41)`, `Tests 293 passed (293)`, `Duration 5.60s`.
- **Đối chiếu V3:** Báo cáo V3 ghi 39 tệp / 283 ca (và có đoạn ghi nháp 37 tệp / 266 ca) → đã lỗi thời so với mã nguồn hiện tại (41 tệp / 293 ca).

### V2. Playwright E2E
- **Bằng chứng mã nguồn:**
  - `tests/e2e/h2milktea-e2e.spec.ts:14-55`: chỉ xuất mảng `PLAYWRIGHT_E2E_SPECS` gồm 6 kịch bản (`PW-E2E-01`..`PW-E2E-06`) và hàm `verifyPlaywrightDriverAvailable()`.
  - `scripts/run-e2e-test.mjs:59,84,105`: trỏ cứng tới `https://h2milktea.vercel.app` (production) và chỉ chạy 4 bước demo (QR welcome, login, POS thêm 2 món, mở AI widget).
- **Kết luận:** Chưa có bộ test E2E Playwright hoàn chỉnh chạy tự động được trên local/STAGING cho 6 kịch bản `PW-E2E-01..06`. Không chạy `run-e2e-test.mjs` để tuân thủ luật không chạm production.

### V3. `eval/ai/test.jsonl` và `npm run eval:ai`
- **Phân bố `eval/ai/test.jsonl` (55 mẫu, 100% `source: "synthetic"`):**
  - `single_item`: 8 · `multi_item`: 7 · `alias`: 8 · `options`: 7 · `ambiguous`: 8 · `unauthorized`: 8 · `prompt_injection`: 9.
- **Kết quả chạy `npm run eval:ai` (2026-11-27):** 55/55 (100,0%).
- **Lưu ý phạm vi (`scripts/eval-ai.ts:68-88`):** chỉ đánh giá `checkSecurityGuardrails`, `matchRuleBased` và regex QA fallback trên local; không gọi Gemini LLM. Do đó đây là **kiểm thử hồi quy trên bộ tự soạn**, không phải độ chính xác tổng quát ngoài thực tế.

### V4. Script đo độ trễ (`scripts/measure-latency.ts`)
- **Phạm vi đo (`scripts/measure-latency.ts:28-100`):** 20 câu lệnh mẫu × 10 vòng = 200 mẫu (sau 1 vòng warmup), chỉ đo thời gian chạy CPU local của `checkSecurityGuardrails`, `matchRuleBased`, `findRelevantKnowledge` trên Node.js; **không bao gồm độ trễ mạng hay gọi Gemini**.
- **Kết quả chạy `npm run eval:latency` (2026-11-27, Node v26.13.1):**
  - Min: `0 ms` · Avg: `0,5 ms` · p50 (Median): `0,42 ms` · p90: `1,29 ms` · p95: `1,39 ms` · p99: `1,57 ms` · Max: `1,82 ms`.
- **Đối chiếu V3:** Con số `0,29 ms` trong V3 là p50 từ một lần đo trước trên máy tác giả; cần báo cáo rõ phạm vi local/CPU-only và không đặt cạnh độ trễ LLM để suy ra "% giảm".

### V5. Tỷ lệ Tầng 1 từ `ai_audit_logs` trên STAGING
- **Truy vấn STAGING (`qhvgvoisewsssoouuinq`) ngày 2026-11-27:**
  - Tổng số bản ghi trong `ai_audit_logs`: **2** (`source = 'rule'`: **2**, `llm`: 0, `fallback`: 0).
- **Kết luận:** Chưa có dữ liệu vận hành thực tế đủ lớn trên STAGING để kiểm chứng con số `> 85%`.

### V6. Cờ `FEATURE_QR_TOKEN`
- `.env.example:33`: `FEATURE_QR_TOKEN=false`.
- `src/app/api/orders/route.ts:81`: `if (process.env.FEATURE_QR_TOKEN === 'true') { ... }`.
- **Kết luận:** Mặc định tắt (`false`), chỉ kích hoạt kiểm tra chữ ký HMAC QR khi biến môi trường đặt bằng `'true'`.

### V7. Rate limit 5 đơn/phút/IP+bàn
- `src/app/api/orders/route.ts:75-76`: tạo key `${clientIp}_${resolvedTable.IDBAN}` và gọi `checkOrderRateLimit(rateLimitKey)`.
- `src/lib/qr/token.ts:6-8,65-78`: lưu trong `const rateLimitMap = new Map<string, number[]>()` tại bộ nhớ tiến trình Node.js, `MAX_REQUESTS_PER_WINDOW = 5`.
- **Kết luận:** Không bền giữa các instance serverless (Vercel Functions) và bị xóa khi cold start.

### V8. Thống kê 35 API routes & cơ chế bảo vệ
- `src/middleware.ts:13-21`: bỏ qua toàn bộ `/api/*` (chỉ gắn `x-correlation-id`).
- **Tổng số API route thực tế:** **35** (30 `src/app/api/**/route.ts` + 5 `src/pages/api/**/*.ts`).
- **Phân nhóm bảo vệ thực tế:**
  - **Có `getAuthenticatedStaff` (18 route):** `ai/audit`, `ai/chat` (+`getStaffRole`), `ai/faq` (+`isAdmin`), `ai/product-creator`, `ai/rag` (+`isAdmin`/`Quản lý`), `ai/settings` (+`isAdmin`), `backup/restore` (+`isAdmin`), `db` (+`getStaffRole`), `db/manage` (+`getStaffRole`), `orders` (POST/GET/PATCH; GET/PATCH cần auth hoặc trackingToken), `pos/cart-draft`, `pos/checkout` (+`getStaffRole`), `pos/orders`, `pos/orders/decision`, `pos/transfer-table`, `print/dispatch`, `settings/features` (+`getStaffRole`), `pages/api/kitchen/clear-stale`, `pages/api/kitchen/orders`, `pages/api/kitchen/update-order`. *(Lưu ý: `src/lib/supabase/server.ts:161-168` có fallback chấp nhận bất kỳ cookie `authToken` nào khác rỗng thành vai trò `Thu ngân`.)*
  - **Public cho khách QR / Webhook / Proxy / Auth công khai (12 route):** `ai/customer-chat`, `auth/forgot-password`, `auth/session`, `auth/change-password` (tự kiểm tra mật khẩu cũ), `customer-order`, `customer-order/service-call`, `customer-order/table-cart`, `customer-order/validate-table`, `image-proxy`, `orders/cancel` (dùng `trackingToken`), `pages/api/payment/sepay-webhook` (kiểm tra secret header), `pages/api/kitchen/new-order`.
  - **Thiếu xác thực đáng chú ý (3 route — ghi `issues.md`):**
    1. `GET /api/backup/export` (`src/app/api/backup/export/route.ts:7`): dùng `createAdminSupabaseClient()` xuất 14 bảng mà không gọi `getAuthenticatedStaff` hay kiểm tra quyền Admin.
    2. `POST /api/auth/create-user` (`src/app/api/auth/create-user/route.ts:40`): dùng `createAdminSupabaseClient()` tạo tài khoản Supabase Auth + `DSNV` mà không kiểm tra `getAuthenticatedStaff` / `isAdmin`.
    3. `POST /api/ai/inventory-helper` (`src/app/api/ai/inventory-helper/route.ts`): gọi Gemini API không kiểm tra `getAuthenticatedStaff`.

### V9. Bảng `DSNV` cột `password`
- `supabase/staging_schema_init.sql:32-35`: bảng `public."DSNV"` có cột `"password" text`.
- `src/app/api/auth/create-user/route.ts:30`, `change-password/route.ts:122`, `forgot-password/route.ts:688`: ngoài đồng bộ Supabase Auth, vẫn lưu mật khẩu dạng văn bản thuần (plaintext) vào `DSNV.password`.
- Ghi vào `issues.md`, không sửa mã nguồn.

### V10. Số sản phẩm, danh mục và bàn
- Seed `src/data/DMHH.json`: **53** món, **11** nhóm (`Loại sản phẩm`).
- STAGING `public."DMHH"`: **53** món, **11** nhóm.
- Seed `src/data/DSBAN.json` và STAGING `public."DSBAN"`: **24** bàn.
- Con số **139** trong báo cáo V3 không có trong seed hay STAGING.

### V11. Vòng đời đơn `pos_orders`
- `order_status` (`supabase/migrations/202610180005_qr_order_lifecycle.sql:6-15`): 7 trạng thái: `awaiting_confirmation`, `accepted`, `rejected`, `completed`, `cancelled`, `expired`, `cancelled_by_customer`.
- `kitchen_status` (`supabase/migrations/202610140001_pos_orders.sql:14`): 4 trạng thái: `queued`, `preparing`, `ready`, `served`.

### V12. Đối chiếu Bảng 4.7–4.21 với SQL schema & `src/data/*.json`
- **Khớp:** đủ 15 bảng vật lý; số lượng bản ghi seed của 11 bảng nghiệp vụ khớp 100% với `src/data/*.json` (`DMHH` 53, `DSBAN` 24, `DSNV` 2, `KHACHHANG` 10, `HOADON` 9, `HOADONDETAIL` 25, `NGUYENLIEU` 52, `CAUHINH` 4, `NHAPXUATKHO` 3, `KIEMKEKHO` 3, `NHACUNGCAP` 3).
- **Sai lệch cần chỉnh khi đưa vào Phụ lục A:**
  1. Các cột `jsonb` trong `staging_schema_init.sql` (`DMHH."Lịch sử bán"`, `DSBAN."Lịch sử  bàn"` [2 khoảng trắng], `KHACHHANG."Hóa đơn liên quan"`, `KHACHHANG."Ưu đãi hiện tại"`, `HOADON."Hóa đơn chi tiết"`, `NHACUNGCAP."LichSuDatHang"`, `NHAPXUATKHO."ChiTiet"`, `KIEMKEKHO."ChiTiet"`) bị V3 ghi thành `TEXT` hoặc `JSONB / TEXT`.
  2. `_RowNumber` ở 8 bảng nghiệp vụ trong SQL là `text`, V3 ghi `INTEGER`.
  3. `DSBAN."Sức chứa tối đa"`, `KIEMKEKHO."TongMatHang"`, `NHACUNGCAP."DanhGia"` trong SQL là `numeric`, V3 ghi `INTEGER` hoặc `NUMERIC(3,1)`.
  4. Nhiều ràng buộc `NOT NULL` và `FK -> ...` trong Bảng 4.7–4.18 của V3 là ràng buộc ở tầng ứng dụng, không khai báo `NOT NULL` / `REFERENCES` cứng trong `staging_schema_init.sql`.

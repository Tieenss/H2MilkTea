# Bảng số liệu chuẩn (Facts — Phase 0)

> Mọi con số dùng trong báo cáo V4 đều phải truy xuất được từ bảng này. Số liệu thiếu bằng chứng nằm ở mục **Chưa xác nhận** và không được viết thành số khẳng định trong báo cáo.

---

## 1. Số liệu đã xác nhận (Verified)

| Hạng mục | Giá trị chuẩn | Phạm vi / Ghi chú | Nguồn kiểm chứng |
|---|---|---|---|
| Số bảng CSDL vật lý | **15 bảng** | 11 bảng nghiệp vụ + 4 bảng vận hành/AI (`pos_orders`, `pos_cart_drafts`, `app_settings`, `ai_audit_logs`) | `supabase/staging_schema_init.sql` + `202610180006_ai_audit_logs.sql` |
| Số tệp migration SQL | **7 tệp** | Kèm 7 tệp rollback tương ứng | `supabase/migrations/*.sql` |
| Số món thực đơn (seed & STAGING) | **53 món** | 11 nhóm (`Loại sản phẩm`) | `src/data/DMHH.json`, STAGING `DMHH` (2026-11-27) |
| Số bàn & Không gian quán | **4 khu vực linh hoạt** (`16` mã bàn Cloud DB vận hành / `24` mã bàn seed kiểm thử) | 4 khu vực (`Phòng hát`, `Quầy`, `Vườn`, `Mang về`) bố trí bàn ghế linh hoạt, không cố định số bàn từng khu | SSOT v1.0, Cloud DB, `src/data/DSBAN.json` |
| Phân quyền RBAC | **5 vai trò** | `Admin/Giám đốc`, `Quản lý`, `Thu ngân/Nhân viên POS`, `Pha chế/Bếp`, `Khách QR` (tách riêng Quản lý và Thu ngân) | `src/lib/auth/rbac.ts`, SSOT v1.0 |
| Định mức công thức BOM (`CAUHINH`) | **18 định mức chuẩn** | `CFG001`–`CFG018` trên Cloud DB sạch (`4` dòng là seed tĩnh ban đầu trong `src/data/CAUHINH.json`) | Cloud DB sạch, SSOT v1.0 |
| Chính sách Giá, VAT, Thanh toán & CRM | Size L `+5.000đ`, Topping `+5.000đ`/`+10.000đ`; **VAT mặc định TẮT (0%)**; **chỉ tích hợp SePay** | Soft Delete hóa đơn (`Đã hủy` + lý do + vết thao tác); CRM hiện tại `VIP ≥ 20tr`, `Kim cương ≥ 50tr` (kiến nghị điều chỉnh `1tr/3tr`) | SSOT v1.0, `src/pages/api/payment/sepay-webhook.ts` |
| Dữ liệu seed các bảng khác | `DSNV`: 2, `KHACHHANG`: 10, `HOADON`: 9, `HOADONDETAIL`: 25, `NGUYENLIEU`: 52, `CAUHINH`: 4 (seed tĩnh), `NHAPXUATKHO`: 3, `KIEMKEKHO`: 3, `NHACUNGCAP`: 3 | Dữ liệu khởi tạo mẫu | `src/data/*.json` |
| Tổng số API routes | **35 routes** | 30 trong `src/app/api/**/route.ts` + 5 trong `src/pages/api/**/*.ts` | Danh sách file trong repo (2026-11-27) |
| Trạng thái `pos_orders.order_status` | **7 trạng thái** | `awaiting_confirmation`, `accepted`, `rejected`, `completed`, `cancelled`, `expired`, `cancelled_by_customer` | `supabase/migrations/202610180005_qr_order_lifecycle.sql:6-15` |
| Trạng thái `pos_orders.kitchen_status` | **4 trạng thái** | `queued`, `preparing`, `ready`, `served` | `supabase/migrations/202610140001_pos_orders.sql:14` |
| Rate limit đặt món QR | **5 đơn / phút / IP + bàn** | Lưu `Map` trong bộ nhớ tiến trình Node.js | `src/lib/qr/token.ts:6-8`, `src/app/api/orders/route.ts:75-76` |
| Cờ `FEATURE_QR_TOKEN` | **Mặc định `false`** | Chỉ bật khi env `FEATURE_QR_TOKEN === 'true'` | `.env.example:33`, `src/app/api/orders/route.ts:81` |
| Kiểm thử tự động (`npm test`) | **41 tệp / 293 ca (100% pass)** | Chạy Vitest ngày 2026-11-27, commit `afadab4` | `npx vitest run` (log `scratch/vitest-out.txt`) |
| Kiểm thử hồi quy AI (`npm run eval:ai`) | **55 / 55 mẫu (100,0%)** | Bộ tự soạn (`source: synthetic`), 7 nhóm, chỉ chạy tầng local (Guardrail + Rule + regex QA), không gọi Gemini | `eval/ai/test.jsonl`, `scripts/eval-ai.ts` |
| Độ trễ AI tầng local (`npm run eval:latency`) | Min `0 ms`, Avg `0,5 ms`, p50 `0,42 ms`, p95 `1,39 ms`, Max `1,82 ms` | 200 mẫu (20 câu × 10 vòng), local Node.js v26.13.1, không gồm mạng/Gemini | `scripts/measure-latency.ts` (chạy 2026-11-27) |
| Chuyển bàn chéo đồng thời (`TC-SYNC-04`) | **20/20 lệnh thành công, 0 lỗi Deadlock**, Avg `166 ms/vòng` | 10 vòng gọi song song `pos_transfer_table_cart(A,B)` & `(B,A)` trên STAGING | Đo thực tế STAGING `qhvgvoisewsssoouuinq` (2026-11-30) |
| Cảnh báo đơn trễ KDS (`TC-KDS-02`) | **Đạt** (nhãn `GẤP` nhấp nháy + viền đỏ `border-red-500`) | Kiểm thử trình duyệt `/kitchen` với 2 đơn trễ 13 phút và 19 phút | Kiểm thử trình duyệt local + STAGING (2026-11-30) |
| Độ trễ đồng bộ Realtime (`NFR-02`) | Min `583 ms`, Avg `651 ms`, **p50 `653 ms`**, **p95 `659 ms`**, Max `661 ms` | 29/30 mẫu ổn định sau kết nối đầu trên `pos_orders` STAGING (`< 1–2 giây`) | Đo thực tế STAGING `qhvgvoisewsssoouuinq` (2026-11-30) |
| Khảo sát tại quán (`2.2.2`) | **N = 50 phiếu**, thời gian `15/10/2026 – 15/11/2026` | Lấy mẫu thuận tiện trực tiếp trên 5 nhóm đối tượng tại quán | Chủ dự án xác nhận (2026-11-30) |
| Bản gốc báo cáo V3 | **26.508 từ**, 87 tiêu đề, 76 chú thích hình, 59 chú thích bảng, 36 bảng XML, 39 ảnh | Trích xuất từ file gốc V3 | `docs/report/inventory.md` |

---

## 2. Chưa xác nhận (Cần chủ dự án cung cấp hoặc đo bổ sung)

| Hạng mục | Giá trị đang có trong V3 | Lý do chưa xác nhận | Hướng xử lý |
|---|---|---|---|
| Kết quả E2E Playwright (`PW-E2E-01..06`) | "xác nhận hiện diện" | `h2milktea-e2e.spec.ts` chỉ là metadata; `run-e2e-test.mjs` trỏ production | Ghi `[CẦN XÁC NHẬN THỦ CÔNG]` hoặc chạy kịch bản trên STAGING/local nếu bổ sung |
| Tỷ lệ giải quyết Tầng 1 thực tế (`ai_audit_logs`) | `> 85%` | STAGING mới có 2 bản ghi (`source = 'rule'`) | Không khẳng định `> 85%` ngoài thực tế; nêu rõ cỡ mẫu STAGING hoặc chờ log thực tế |
| Dữ liệu thô thực nghiệm Trước/Sau & phiếu SUS | Bảng 4.22 trong V3 | Chưa có file dữ liệu thô trong `docs/report/source/raw/` | Áp dụng D4: giữ khung phương pháp, tô vàng `[CẦN SỐ LIỆU THẬT: dữ liệu thô Trước/Sau & SUS]` |
| Thời gian đồng bộ Realtime (`< 1–2 giây`) | Chỉ tiêu NFR | Chưa có phép đo 30 lần trên STAGING | Đo thực tế trên STAGING hoặc ghi `[CẦN SỐ LIỆU THẬT: phép đo đồng bộ Realtime]` |
| Phương pháp chọn mẫu & thời gian khảo sát (2.2.2) | Chưa nêu rõ trong V3 | Thiếu thông tin khảo sát gốc | Chèn `[CẦN SỐ LIỆU THẬT: thời gian & phương pháp chọn mẫu khảo sát]` |
| Thông tin xuất bản Tài liệu tham khảo | Chưa đầy đủ năm/trang/DOI | Chưa đối chiếu ấn bản chính thức | Gắn `[CẦN KIỂM TRA]` để chủ dự án xác nhận |

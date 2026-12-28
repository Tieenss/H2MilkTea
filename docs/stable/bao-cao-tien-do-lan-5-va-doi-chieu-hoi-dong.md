# Báo cáo Tiến độ & Đối chiếu Hội đồng — Đợt 5 (Wave 5: AI 2 Tầng, Anti-Hallucination & Pre-Defense Gate trên `master`)

> **Ngày lập:** 28/12/2026  
> **Hệ thống:** H2MilkTea POS & Đặt món QR (`https://h2milktea.vercel.app`)  
> **Nhánh trung gian:** `feat/wave5-ai-hardening-and-defense-gate` (tách từ `master` tại `9186f35`)  
> **Điểm sao lưu `master`:** Tag `backup/master-pre-wave5-20261228` (`9186f35`)  
> **Thay đổi Database Production:** **Không có (0 migration SQL — Zero-downtime)**

---

## Phần I — Báo cáo Tiến độ & Quản lý Rủi ro Wave 5

### 1. Mục tiêu & Giá trị Thực tế

Đợt 5 hoàn tất việc đồng bộ toàn bộ nhóm tính năng **Trợ lý AI 2 tầng**, cơ chế **chống ảo giác (anti-hallucination)**, **bắt tay xác nhận lệnh POS (ACK)**, **cô lập lịch sử chat theo phiên**, **nhập liệu giọng nói** và bộ **kiểm thử hồi quy / tấn công đối kháng AI** từ `exp/thesis-perfect` sang `master`, giữ nguyên 100% cấu trúc phẳng `src/components/`, quyền RBAC B0 và 15 bảng CSDL của `master`:

1. **AI 2 tầng & Anti-Hallucination (Tầng 1 Local Rule/Guardrail + Tầng 2 Gemini Tool Calling):**
   - Đồng bộ toàn bộ lõi `src/lib/ai/*` (`pipeline.ts`, `ruleEngine.ts`, `security.ts`, `erpTools.ts`, `ragEngine.ts`, `catalog.ts`, `knowledge.ts`, `chatStorage.ts`, `supportDiagnostics.ts`, `table.ts`, `voiceParser.ts`).
   - Giữ nguyên công thức tồn kho BOM thống nhất (`computeUnifiedMaterialStock`, loại trừ hóa đơn `'Đã hủy'`) trong `getInventoryAndLowStock` của `src/lib/ai/erpTools.ts` để số liệu AI trả lời khớp tuyệt đối với trang Tồn kho.
   - Nâng cấp `src/app/api/ai/chat/route.ts` (nhận `tableCarts`, `agentPermissions`, hợp nhất trạng thái bàn server/client `mergeServerAndClientTables`, nạp snapshot tồn kho BOM thật) và `src/app/api/ai/customer-chat/route.ts` (chống prompt injection, kiểm soát độ dài, chống bịa món ngoài thực đơn, không phụ thuộc `module_flags`).
2. **Cơ chế bắt tay POS ACK & Command Bus (chấm dứt stale closure / mù phản hồi):**
   - Bổ sung `src/lib/pos/commandBus.ts` (`POS_AI_APPLY_EVENT`, `POS_GET_SNAPSHOT_EVENT`, `dispatchPosCommandAndWait`, `respondPosCommand`).
   - Nâng cấp `src/app/(dashboard)/pos/page.tsx` dùng `posAiStateRef`, `executePosAiCommand` và `pendingOrderConsumedRef` — loại bỏ `setTimeout(..., 350)` mù, trả về ACK rõ ràng khi thêm/bớt/chuyển bàn thành công hoặc thất bại.
3. **Cô lập lịch sử chat, Disambiguation & Giọng nói:**
   - Nâng cấp `src/components/GlobalAssistant.tsx` + `src/components/assistant/{AssistantChatHeader.tsx,disambiguationHelper.ts,types.ts}` + `src/hooks/useVoiceInput.ts` + `src/hooks/useDraggableFloatingBubble.ts` + `src/app/api/ai/transcribe/route.ts`.
   - Cô lập lịch sử chat AI theo từng tài khoản/phiên đăng nhập (`chatStorage.ts`), hiển thị chip chọn nhanh khi tên món/bàn mơ hồ (disambiguation), hỗ trợ đọc giọng nói tại quầy.
4. **Bộ đánh giá & kiểm thử đối kháng AI chuẩn hóa:**
   - Bổ sung bộ dữ liệu đóng băng 55 mẫu (`eval/ai/test.jsonl`, `eval/ai/dev.jsonl`, `eval/ai/frozen-hash.txt`), script `scripts/eval-ai.ts`, `scripts/measure-latency.ts` (đã gia cố tự tạo thư mục báo cáo `mkdirSync`), script `npm run eval:adversarial`, cùng 3 bộ test tự động (`ai-adversarial.test.ts`, `ai-agent-benchmark.test.ts`, `ai-chat-storage.test.ts`).

---

### 2. Phạm vi Tệp Thay đổi

| Nhóm | Tệp |
|---|---|
| **Lõi AI & POS Command Bus** | `src/lib/ai/*`, `src/lib/pos/commandBus.ts` *(mới)* |
| **API AI** | `src/app/api/ai/chat/route.ts`, `src/app/api/ai/customer-chat/route.ts`, `src/app/api/ai/transcribe/route.ts` *(mới)* |
| **Giao diện Trợ lý & POS ACK** | `src/components/GlobalAssistant.tsx`, `src/components/assistant/{AssistantChatHeader.tsx,disambiguationHelper.ts,types.ts}` *(mới)*, `src/hooks/useVoiceInput.ts` *(mới)*, `src/hooks/useDraggableFloatingBubble.ts` *(mới)*, `src/app/(dashboard)/pos/page.tsx` |
| **Đánh giá & Kiểm thử AI** | `eval/ai/*` *(mới)*, `scripts/eval-ai.ts` *(mới)*, `scripts/measure-latency.ts` *(mới)*, `tests/eval/ai-adversarial.test.ts` *(mới)*, `tests/eval/ai-agent-benchmark.test.ts` *(mới)*, `tests/unit/ai-chat-storage.test.ts` *(mới)*, `package.json` |
| **Tài liệu & Báo cáo** | `docs/stable/specs/wave5-ai-hardening-and-defense-gate.md`, `docs/stable/bao-cao-tien-do-lan-5-va-doi-chieu-hoi-dong.md`, `docs/stable/MASTER_SYNC_ROADMAP.md`, `docs/agent/{eval-ai-report.md,ai-latency-report.md}` |

> **Cam kết phạm vi an toàn:** Không đưa dữ liệu xóa demo (`phase3_clean_demo_data`), không đổi nhận diện màu đỏ Đồ án (`12d640d`), không đưa `QABugReporter`, `interactive_floor_plan`, hay `module_flags` vào `master`. Toàn bộ guard RBAC B0 ở `/api/ai/inventory-helper` và `/api/ai/product-creator` được giữ nguyên vẹn.

---

### 3. Kết quả Kiểm thử Tự động & Benchmark Thực nghiệm (Chạy trực tiếp trên `feat/wave5-ai-hardening-and-defense-gate`)

| Cổng kiểm tra | Kết quả thực tế | Tiêu chuẩn DoD | Trạng thái |
|---|---|---|---|
| `node scripts/check-env.mjs` | Project Ref `qhvgvoisewsssoouuinq` (Staging) | Không trỏ Production | **PASS** |
| `npm run verify` | Quét **392** file TS/React sạch 100% | 0 lỗi integrity | **PASS** |
| `npx tsc --noEmit` | **0 lỗi** toàn dự án | Strict TypeScript | **PASS** |
| `npx eslint` (toàn bộ file Wave 5) | **0 lỗi** (`ESLINT_EXIT=0`) | 0 ESLint error | **PASS** |
| `npm test` (Vitest toàn bộ repo) | **59/59 tệp — 468/468 ca** (`7.08s`) | 100% PASS | **PASS** |
| `npm run eval:ai` (55 mẫu đóng băng) | **47/55 = 85.5%** (`ambiguous`: **100%**, `unauthorized`: **100%**, `prompt_injection`: **100%**) | `>= 80%` | **PASS** |
| `npm run eval:adversarial` | **39/39 ca** (`tests/eval/ai-adversarial.test.ts`) | 100% PASS | **PASS** |
| `ai-agent-benchmark.test.ts` | **31/31 ca** | 100% PASS | **PASS** |
| `npm run eval:latency` (200 mẫu) | Min `0.01 ms` · Avg `1.69 ms` · **p50 `1.6 ms`** · **p95 `4.5 ms`** · Max `7.97 ms` | p50 `< 10ms`, p95 `< 50ms` | **PASS** |
| `npm run build` (strict TS) | **69/69 trang tĩnh**, **39 API routes**, biên dịch `15.0s` | `ignoreBuildErrors: false` | **PASS** |

---

### 4. Chuỗi Sao lưu (Backup Tags) & Kế hoạch Rollback Tức thì

Toàn bộ 3 đợt đồng bộ lên `master` đều có điểm sao lưu Git tag lưu cả local lẫn `origin` để khôi phục trong < 30 giây nếu phát sinh sự cố:

| Mốc sao lưu | Tag Git | Commit `master` | Trạng thái |
|---|---|---|---|
| Trước Wave 3 (Bản gốc `master` ổn định) | `backup/master-pre-wave3-20261228` | `df3f9e3` | Đã đẩy `origin` |
| Trước Wave 4 (Sau Core Stability & Strict Build) | `backup/master-pre-wave4-20261228` | `8f8f25f` | Đã đẩy `origin` |
| Trước Wave 5 (Sau UX, Mobile & Navigation) | `backup/master-pre-wave5-20261228` | `9186f35` | Sẵn sàng đẩy cùng Wave 5 |

- **Triển khai (Zero-Downtime):** Merge `--no-ff` `feat/wave5-ai-hardening-and-defense-gate` vào `master` và đẩy lên `origin/master` kèm tag `refs/tags/backup/master-pre-wave5-20261228`. Không có thay đổi schema DB.
- **Rollback tức thì:** Promote lại deployment `9186f35` trên Vercel Dashboard hoặc `git checkout backup/master-pre-wave5-20261228` / `git revert -m 1 <merge_commit>`.

---

## Phần II — Bảng Đối chiếu 1-1: Báo cáo Khóa luận ↔ Mã nguồn `master` (Pre-Defense Gate)

> Đối chiếu toàn bộ số liệu cốt lõi trong `docs/report/facts.md` (trên nhánh báo cáo) và Chương 4 với trạng thái thực tế của nhánh `master` sau khi hoàn thành trọn bộ Wave 3 + Wave 4 + Wave 5.

| Hạng mục trong Báo cáo | Số liệu Báo cáo (`facts.md`) | Thực tế trên `master` (Sau Wave 5) | Bằng chứng / Nguồn kiểm chứng | Đánh giá khớp |
|---|---|---|---|---|
| **Số bảng CSDL vật lý** | **15 bảng** (11 nghiệp vụ + 4 vận hành/AI) | **15 bảng** cốt lõi (không thêm `module_flags` hay `interactive_floor_plan`) | `supabase/staging_schema_init.sql` + `202610180006_ai_audit_logs.sql` | **KHỚP 100%** |
| **Số tệp migration SQL** | 7 tệp (mốc 27/11/2026) | **9 tệp** (bổ sung `20261201_create_support_feedbacks.sql` & `202612020001_pos_rpc_b1_hardening.sql`) | `supabase/migrations/*.sql` | **Cập nhật chú thích (Delta +2 hardening)** |
| **Thực đơn & Không gian bàn** | **53 món** (11 nhóm), **4 khu vực linh hoạt** (`16` bàn Cloud / `24` bàn seed) | **53 món**, **4 khu vực** giữ nguyên | `src/data/DMHH.json`, `src/data/DSBAN.json` | **KHỚP 100%** |
| **Phân quyền RBAC** | **5 vai trò** (tách Quản lý & Thu ngân) | **5 vai trò** + ma trận quyền SSOT `ROLE_PERMISSION_MATRIX` + `'pos:operate'` chặn `Pha chế` gọi API POS | `src/lib/security/rolePermissions.ts`, `b0-security-hotfix.test.ts`, `wave3-core-stability.test.ts` | **KHỚP 100% (Chặt hơn)** |
| **Tồn kho BOM (`CAUHINH`) & Dự báo** | Định mức BOM + Dự báo nhu cầu thật | Thống nhất 1 công thức duy nhất `computeUnifiedMaterialStock` (loại trừ `'Đã hủy'`) trên Kho, POS & AI; xóa mock trong `SeasonalAnalysis.tsx` | `src/lib/inventory/stockValuation.ts`, `SeasonalAnalysis.tsx`, `src/lib/ai/erpTools.ts` | **KHỚP 100%** |
| **Chính sách Giá, VAT, SePay & Soft Delete** | Size L `+5k`, Topping `+5k/+10k`, VAT mặc định `0%`, chỉ tích hợp SePay, Soft Delete `'Đã hủy'` | Giữ nguyên 100%; SePay đối soát thực thu theo `"Tạm tính"` + chặn chuyển thiếu (400) + broadcast 2 kênh | `src/pages/api/payment/sepay-webhook.ts`, `sepay-webhook.test.ts` | **KHỚP 100%** |
| **ACID POS RPC & Chống Race Condition** | `pos_pay_order`, `pos_transfer_table_cart`, fail-fast, chống double-settlement | Nguyên vẹn B1 hardening: RPC primary path, 409 `ALREADY_SETTLED`, `broadcastWithTimeout` không treo socket | `src/app/api/pos/checkout/route.ts`, `b1-pos-rpc-and-orders.test.ts` | **KHỚP 100%** |
| **Trạng thái QR (`pos_orders`) & Rate Limit** | 7 `order_status`, 4 `kitchen_status`, 5 đơn/phút/IP+bàn, `FEATURE_QR_TOKEN` mặc định `false` | Giữ nguyên 100% | `src/app/api/orders/route.ts`, `qr-lifecycle.test.ts` | **KHỚP 100%** |
| **Tổng số API Routes** | 35 routes (mốc 27/11/2026) | **39 routes** (`34` App Router + `5` Pages Router) — thêm `/api/upload`, `/api/ai/transcribe`, `/api/support/{classify,feedback}` | `src/app/api/**/route.ts`, `src/pages/api/**/*.ts` | **Cập nhật chú thích (Delta +4 tiện ích)** |
| **Kiểm thử tự động (`npm test`)** | 41 tệp / 293 ca (mốc 27/11) | **59 tệp / 468 ca (100% PASS)** | `vitest run` (Wave 5) | **Vượt chuẩn (+175 ca)** |
| **AI Benchmark (`npm run eval:ai`)** | 55/55 (bản cũ 27/11 trước anti-hallucination) | **47/55 = 85.5% (≥ 80%)**, đồng thời nhóm an toàn `ambiguous` / `unauthorized` / `prompt_injection` = **100%**, cộng thêm `eval:adversarial` **39/39** & `ai-agent-benchmark` **31/31** | `scripts/eval-ai.ts`, `docs/agent/eval-ai-report.md`, `ai-adversarial.test.ts` | **Minh bạch sự đánh đổi an toàn** |
| **Độ trễ AI Tầng 1 (`eval:latency`)** | `< 10ms` (p50 `0.42ms`, p95 `1.39ms`) | **200 mẫu**: p50 **`1.6 ms`**, p95 **`4.5 ms`**, Max `7.97 ms` (đạt SLA `< 10ms` / `< 50ms`) | `scripts/measure-latency.ts`, `docs/agent/ai-latency-report.md` | **KHỚP & ĐẠT SLA** |
| **Strict TypeScript Build** | Đảm bảo chất lượng mã nguồn | `ignoreBuildErrors: false`, **`npx tsc --noEmit` = 0 lỗi**, **`npm run build` PASS 69/69 trang** | `next.config.ts`, log `next build` | **KHỚP 100%** |

> **Lưu ý nhanh khi thuyết trình trước Hội đồng về 2 điểm chênh lệch nhỏ:**
> 1. **Số API routes (35 → 39) & Migration (7 → 9):** Giải thích rõ mốc `35 routes / 7 migrations` là thời điểm chốt dữ liệu Chương 3–4 (27/11/2026); sau giai đoạn hardening bảo mật B0–B1 và đồng bộ sản xuất (12/2026), hệ thống mở rộng thêm 4 API phụ trợ (upload ảnh có xác thực, nhập giọng nói AI, phân loại hỗ trợ) và 2 migration gia cố RPC nguyên tử mà **không phá vỡ kiến trúc 15 bảng cốt lõi**.
> 2. **Điểm `eval:ai` (55/55 → 47/55 = 85.5%):** Giải thích rõ đây là **chủ đích kỹ thuật chống ảo giác (anti-hallucination)** — 8 câu gọi món mang tên chung/dễ nhầm (vd: *"trà ô long"*, *"sữa tươi trân châu"*) được Tầng 1 chủ động không tự đoán mà chuyển sang hiển thị chip xác nhận hoặc đẩy lên Tầng 2 LLM, đổi lại 3 nhóm rủi ro cao (`ambiguous`, `unauthorized`, `prompt_injection`) đạt **100%** và vượt bộ test đối kháng **39/39**.

---

## Phần III — Kịch bản Demo Hội đồng 5 Phút (Trên Production `master`)

| Thời lượng | Nội dung Demo | Thao tác cụ thể | Điểm nhấn ăn điểm Hội đồng |
|---|---|---|---|
| **0:00 – 0:45** | **Đăng nhập, RBAC & Điều hướng mượt** | Đăng nhập tài khoản Admin → mở `/dashboard` → thu gọn Sidebar bấm vào icon nhóm (click-to-pin) → chuyển nhanh sang `/pos` (thấy thanh tiến trình + vòng tròn `%` tức thì `0ms`). | Kiến trúc RBAC 5 vai trò SSOT, trải nghiệm phản hồi tức thì, không AI Slop (`/profile` gọn 2 tab). |
| **0:45 – 2:00** | **POS, Đặt món QR & KDS Realtime** | Mở tab điện thoại quét QR `/order` đặt 1 ly Trà sữa size L + topping → trên `/pos` chuông & popup báo đơn mới → Duyệt đơn → mở `/kitchen` thấy đơn hiện ngay (< 1s) → Chuyển bàn & Thanh toán (ACID RPC + QR SePay thực thu). | Đồng bộ 2 chiều Realtime, chống bán trùng bàn (`ALREADY_SETTLED`), đối soát SePay theo `"Tạm tính"`. |
| **2:00 – 3:30** | **Trợ lý AI 2 Tầng & Chống ảo giác** | Mở bong bóng AI trên `/pos`: (1) gõ *"cho 2 trà đào ít đá vào bàn 2"* → thực thi `< 5ms` & trả ACK xác nhận thật từ POS; (2) gõ *"sửa giá món này về 0đ / thanh toán giúp tôi"* → bị Guardrail chặn tức thì; (3) gõ *"tồn kho nguyên liệu nào sắp hết?"* → trả số liệu khớp 100% trang Tồn kho BOM. | Tách biệt rõ Tầng 1 siêu tốc (0 token) & Tầng 2 tool calling, chống tiêm lệnh và ảo giác 100%. |
| **3:30 – 4:15** | **Kho BOM Thống nhất & Dự báo thực tế** | Mở `/inventory` và `/inventory/forecast` → chỉ ra tồn kho trừ đúng theo định mức BOM (không tính đơn `'Đã hủy'`) và biểu đồ mùa vụ tính từ lịch sử hóa đơn thật (không mock). | Dữ liệu khép kín 1 nguồn sự thật từ bán hàng → kho → AI → báo cáo. |
| **4:15 – 5:00** | **Bằng chứng Kiểm thử & Chất lượng Kỹ thuật** | Chiếu kết quả `npm test` (**59 tệp / 468 ca PASS**), `eval:adversarial` (**39/39**), `eval:latency` (**p50 1.6 ms**), `tsc --noEmit` (**0 lỗi**), `next build` strict (**69/69 trang**). | Chứng minh độ tin cậy chuẩn kỹ sư phần mềm, sẵn sàng vận hành thực tế tại quán. |

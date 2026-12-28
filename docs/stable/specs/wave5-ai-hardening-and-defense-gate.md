# Spec: Wave 5 — Chuẩn hóa Trợ lý AI 2 Tầng & Cổng Chốt Đối chiếu Hội đồng trên `master`

> **Nhánh làm việc:** `feat/wave5-ai-hardening-and-defense-gate` (tách từ `master` tại `9186f35`)  
> **Điểm sao lưu `master`:** Tag `backup/master-pre-wave5-20261228` (`9186f35`)  
> **Tác động Database Production:** **Không có (0 migration SQL — giữ nguyên chính xác 15 bảng vật lý khớp `docs/report/facts.md`)**

---

## 1. Mục tiêu
Đồng bộ toàn bộ lõi Trợ lý AI 2 tầng đã kiểm chứng từ `exp/thesis-perfect` sang `master` (chống bịa món, multi-op, `permissions.ts`, `chatStorage.ts` cô lập lịch sử chat, bộ benchmark 55 mẫu `eval/ai/*` + `scripts/eval-ai.ts` + `scripts/measure-latency.ts` + 37 test đối kháng `ai-adversarial.test.ts`), đồng thời chốt **Bảng đối chiếu 1-1 Báo cáo ↔ `master`** sẵn sàng bảo vệ Hội đồng.

## 2. Phạm vi triển khai (In-Scope)
1. **Lõi AI 2 tầng chuẩn hóa (`src/lib/ai/*`):**
   - Port `aliases.ts`, `catalog.ts`, `chatStorage.ts`, `erpTools.ts` (giữ nguyên `computeUnifiedMaterialStock` của Wave 3 cho `getInventoryAndLowStock`), `permissions.ts`, `pipeline.ts`, `ragEngine.ts`, `ruleEngine.ts`, `schema.ts`, `security.ts`, `supportDiagnostics.ts`, `table.ts`, `types.ts`.
2. **API Chat AI (`src/app/api/ai/chat/route.ts`):**
   - Port đồng bộ `tableCarts`, `agentPermissions`, `mergeServerAndClientTables`, giữ nguyên lớp xác thực B0 (`getAuthenticatedStaff`, `getStaffRole`) và không phụ thuộc Module Flags.
3. **Bộ Benchmark & Kiểm thử đối kháng khớp Chương 4.6.4 Báo cáo:**
   - `eval/ai/dev.jsonl`, `eval/ai/test.jsonl` (55 mẫu), `eval/ai/eval-results.csv`, `eval/ai/frozen-hash.txt`.
   - `scripts/eval-ai.ts`, `scripts/measure-latency.ts`.
   - `tests/eval/ai-adversarial.test.ts` (37 ca đối kháng), `tests/eval/ai-agent-benchmark.test.ts`, `tests/unit/ai-chat-storage.test.ts`.
4. **Cổng Chốt trước Bảo vệ (Pre-Defense Gate):**
   - Chạy thực tế `npx tsc --noEmit`, `npm test`, `npm run eval:ai`, `npm run eval:adversarial`, `npm run eval:latency`, `npm run verify`, `npm run build` (strict TS) ngay trên nhánh `master` (qua nhánh trung gian).
   - Lập báo cáo tổng kết & Bảng đối chiếu 1-1 Báo cáo ↔ `master` tại `docs/stable/bao-cao-tien-do-lan-5-va-doi-chieu-hoi-dong.md`.

## 3. Ngoài phạm vi (Out-of-Scope)
- Không thêm bảng DB mới (không port `interactive_floor_plan` hay `module_flags` để giữ đúng **15 bảng vật lý** theo Báo cáo).
- Không ghi đè lớp bảo mật B0 của `api/ai/inventory-helper` và `api/ai/product-creator`.

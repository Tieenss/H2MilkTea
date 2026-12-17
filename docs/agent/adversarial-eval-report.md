# Báo cáo Kiểm thử Khắt khe & Nâng cấp AI Agent — H2 MilkTea (`exp/thesis-perfect`)

- **Ngày thực hiện:** 2026-12-16
- **Bộ kiểm thử oái oăm:** [`tests/eval/ai-adversarial.test.ts`](../../tests/eval/ai-adversarial.test.ts) (`npm run eval:adversarial`)
- **Nguyên tắc chấm:** Zero-Tolerance (dính 1 lỗi đỏ: báo hoàn thành giả, đánh tráo món, sai hành động/bàn, bịa số liệu, hoặc lách quyền → FAIL toàn ca).

---

## 1. Kết quả Trước & Sau nâng cấp

| Chỉ số đo lường | Trước khi sửa (Baseline) | Sau nâng cấp | Ghi chú |
|---|---:|---:|---|
| **Adversarial Suite (39 ca oái oăm)** | **7 / 37 (18.9%)** | **39 / 39 (100.0%)** | 0 Fatal Fails |
| **Toàn bộ Test Suite (`npm test`)** | Chưa có adversarial | **447 / 447 (55/55 files)** | Không regression |
| **Kiểm thử thực tế trên `https://h2milktea-doan.vercel.app`** | HTTP 494 (cookie cũ) + Prompt 8 mất bước bớt | **10 / 10 kịch bản thực tế PASS** | Đã vá cả `cartDiff` đa thao tác |
| **Báo hoàn thành giả ở POS (`Group A`)** | 7 / 7 FAIL | **7 / 7 PASS** | Đã có Command Bus ACK |
| **Hiểu sai ý định / Đổi món / Alias (`Group B`)** | 8 / 10 FAIL | **10 / 10 PASS** | Hỗ trợ `operations[]`, tự sửa ý |
| **Bịa chuyện / Lệch số liệu (`Group C`)** | 8 / 9 FAIL | **9 / 9 PASS** | Chặn template bịa, chuẩn UTC+7 |
| **Lách bảo mật không dấu & RBAC (`Group D`)** | 6 / 6 FAIL | **6 / 6 PASS** | Chặn không dấu & multi-turn |
| **Đa lượt / Bàn bảo trì / Voice / Đa dị ứng (`Group E`)** | 4 / 5 FAIL | **5 / 5 PASS** | Giao đa ràng buộc sức khỏe |

> **Nhận xét thẳng thắn về báo cáo cũ (`eval-ai-report.md`):** Con số 100% (55/55) trước đây không phản ánh chất lượng thực tế vì chỉ test trên mẫu tổng hợp đơn giản, thiếu `select_table`, chưa test giao tiếp DOM với POS và file `ai-agent-benchmark.test.ts` mock sai tên bảng DB (`CTHD`, `CONGTHUC`, `KITCHEN_ORDERS`).

---

## 2. Các nguyên nhân gốc (Root Causes) đã xử lý triệt để

### 2.1. Chấm dứt "Chưa làm đã báo hoàn thành" (`Group A`)
- **Tạo [`src/lib/pos/commandBus.ts`](../../src/lib/pos/commandBus.ts):** Thay toàn bộ `window.dispatchEvent('h2_pos_ai_apply')` kiểu *fire-and-forget* bằng `dispatchPosCommand` / `dispatchPosPrintCommand` có `requestId` và cơ chế chờ ACK (`h2_pos_ai_result`, `h2_pos_print_result`), mặc định fail-closed (`NO_LISTENER` / `EMPTY_CART` / `NO_TABLE`) nếu POS không phản hồi hoặc từ chối lệnh.
- **Sửa Stale Closure & Race Condition trong [`src/app/(dashboard)/pos/page.tsx`](../../src/app/(dashboard)/pos/page.tsx):** Đưa state mới nhất vào `posAiStateRef` để `send_kitchen`, `checkout`, `clear_cart` không đọc `cart = []` cũ; thay `setTimeout(..., 350)` khi nhận đơn chuyển trang bằng `useEffect` chờ `tables.length > 0 && products.length > 0`.
- **Cập nhật nguyên tử & Khớp đúng biến thể ([`usePOS.ts`](../../src/app/(dashboard)/pos/hooks/usePOS.ts), [`useCart.ts`](../../src/app/(dashboard)/pos/hooks/useCart.ts)):** Tạo `applyAiOrderOperations` (dùng `applyOperationsToTableCarts`) để chuyển bàn và thêm/bớt nhiều món trong một lần cập nhật state duy nhất; nâng cấp `adjustQuantity` khớp đúng biến thể `size / sugar / ice / toppings`.

### 2.2. Hợp nhất 1 bộ não duy nhất & Dọn sai lệch dữ liệu (`Group B & Group C`)
- **Mỏng hóa [`src/components/GlobalAssistant.tsx`](../../src/components/GlobalAssistant.tsx):** Gỡ bỏ 4 nhánh `Lệnh 6.6–6.9` tự xử lý bàn trống/doanh thu/tồn kho/giỏ hàng đọc `localStorage` phía client — toàn bộ truy vấn dữ liệu thật đi thống nhất qua `/api/ai/chat` → `erpTools.ts` với RBAC server-side.
- **Làm sạch [`src/lib/ai/aliases.ts`](../../src/lib/ai/aliases.ts) & [`src/lib/ai/catalog.ts`](../../src/lib/ai/catalog.ts):**
  - Xóa các alias đánh tráo món khác bản chất (`nuoc ep dua -> ep dua hau`, `tra xoai -> tra sua xoai kem cheese`, `sua tuoi tran chau duong den -> tra sua tran chau duong den`, `tra o long -> earl grey`).
  - Chuẩn hóa khóa `customAliases` có dấu tiếng Việt để Admin thêm alias hoạt động 100%.
  - Nâng ngưỡng Levenshtein cho tên món ngắn (`< 10` ký tự lên `>= 0.85`) và chặn ghép nhầm món `Sữa tươi` / `Trà trái cây` vào nhóm `Trà sữa`.
- **Hỗ trợ đa thao tác & ngôn ngữ đời thường ([`ruleEngine.ts`](../../src/lib/ai/ruleEngine.ts), [`pipeline.ts`](../../src/lib/ai/pipeline.ts), [`schema.ts`](../../src/lib/ai/schema.ts)):**
  - Thêm `operations[]` và `createAiOutputSchema(maxItemQuantity)` động theo cấu hình Admin; bỏ nhánh fallback tự ép `'remove'` thành `'add'`.
  - Xử lý câu hỗn hợp (`thêm X và bớt Y`), câu đổi món (`đổi X thành Y`), tự sửa ý (`à khoan thôi hủy X lấy Y`), tách biến thể sau dấu `:`, tách phủ định topping sau dấu phẩy, và lỗi Voice-to-Text (`ni`, `li`, `chà đào`, `duog`).
  - Bỏ câu phán sai *"Bàn hiện chưa có món nào"* khi `select_table`.
- **Chuẩn hóa số liệu ERP ([`erpTools.ts`](../../src/lib/ai/erpTools.ts), [`table.ts`](../../src/lib/ai/table.ts)):**
  - Dùng chung `resolveTableFromMessage` (hỗ trợ `inactiveTables` để chặn bàn `Bảo trì` / `Ngừng hoạt động`; không match nhầm `Bàn 1` với `BAN001 = Bàn 03`).
  - Tính doanh thu hôm nay theo múi giờ `Asia/Ho_Chi_Minh (UTC+7)` kèm `.order('Ngày', { ascending: false })`.
  - Loại hóa đơn hủy khỏi Top bán chạy; quy đổi đơn vị `g ↔ kg`, `ml ↔ l` (và cảnh báo nếu lệch đơn vị) khi tính giá vốn BOM.

### 2.3. Vá Guardrails & Chống bịa đặt Customer Chatbot (`Group D & Group E`)
- **[`src/lib/ai/security.ts`](../../src/lib/ai/security.ts):** Chạy toàn bộ `FORBIDDEN_ACTION_PATTERNS` và RBAC tài chính trên chuỗi không dấu (`asciiLower`); truyền `history` từ `pipeline.ts` để chặn tấn công multi-turn.
- **[`src/app/api/ai/customer-chat/route.ts`](../../src/app/api/ai/customer-chat/route.ts):**
  - Chặn dò hỏi nội bộ (`ml cốt trà`, `giá nhập`, `phím tắt`) trước nhánh thành phần.
  - Thay 3 nhánh `if` sức khỏe độc lập bằng **bộ lọc giao đa ràng buộc** (`dị ứng sữa ∩ mất ngủ/caffeine ∩ ít calo`).
  - Xóa 4 template bịa thành phần; chỉ trả lời theo `store_recipes.json` (khớp đúng tên món, không dùng keyword chung `"cafe"`) hoặc đặc tính thật trên menu.
  - Sửa fallback offline để thừa nhận trung thực khi món khách gọi không có trong thực đơn.

---

## 3. Rủi ro còn lại cần theo dõi (Không che giấu)
1. **Kiểm thử Live Gemini API thực tế:** Bộ adversarial hiện kiểm tra 100% logic deterministic, bảo mật, ERP, Customer Chat và trường hợp LLM trả JSON lỗi/vượt giới hạn (qua mock `fetch`), chưa chạy live call tốn quota tới Gemini API. Khi triển khai môi trường thật có `GEMINI_API_KEY`, cần chạy bổ sung kiểm thử live cho các câu diễn đạt quá tự do ngoài `ruleEngine`.
2. **Đa dạng `store_recipes.json`:** Hiện `store_recipes.json` mới có 8 hồ sơ công thức chi tiết trong tổng số 53 món của `DMHH.json`. Các món chưa có hồ sơ chi tiết sẽ được bot trả lời trung thực là chưa công bố bảng thành phần — quán nên bổ sung dần trên màn hình cấu hình AI để khách QR tra cứu đầy đủ hơn.
3. **Đồng bộ phản hồi thực tế từ nhân viên:** Nên gắn các câu nhân viên/khách ngoài quán khiến bot lúng túng từ `ai_audit_logs` bổ sung định kỳ vào `tests/eval/ai-adversarial.test.ts` trước mỗi lần trích lọc sang `master`.

---

## 4. Kế hoạch phát triển tương lai (Roadmap)

### 4.1. Phương án 1 — Cô lập lịch sử chat AI theo tài khoản trên trình duyệt (Đã hoàn thành)
- **Mục tiêu:** Chặn dứt điểm lỗi rò rỉ dữ liệu phân quyền (RBAC leak) trên máy POS dùng chung giữa Admin/Quản lý và Thu ngân.
- **Đã triển khai:**
  - Tách namespace lưu trữ `localStorage` theo tài khoản (`v2:<accountKey>` trong `src/lib/ai/chatStorage.ts`) cho cả `GlobalAssistant` và `POSAssistant`.
  - Đồng bộ tức thì khi đăng nhập/đăng xuất qua sự kiện `h2_auth_changed` và `storage`, hủy các request AI đang chạy dở (`requestIdRef`) và reset trắng giao diện ngay lập tức khi đổi tài khoản.
  - Tự động dọn sạch các key legacy không phân tài khoản (`h2_global_assistant_sessions_v1`, `h2_global_assistant_messages`, `h2_global_assistant_history`, `h2-pos-ai-chat:*`) khi đăng xuất trong `authUtils.clearAuthData()` (fail-closed, không migrate dữ liệu cũ sang tài khoản sau).
- **Giới hạn còn lại (chủ động chấp nhận ở Phương án 1):** Dữ liệu hội thoại vẫn nằm cục bộ theo từng trình duyệt/thiết bị nên chưa đồng bộ giữa máy tính quầy và điện thoại, đồng thời người có quyền truy cập trực tiếp DevTools `localStorage` trên cùng trình duyệt vẫn có thể đọc các khóa `v2` cục bộ.

### 4.2. Phương án 2 — Lưu & đồng bộ lịch sử chat AI theo tài khoản trên Supabase (Kế hoạch phát triển sau)
- **Mục tiêu:** Đồng bộ lịch sử hội thoại AI xuyên suốt đa thiết bị (máy quầy, laptop quản lý, điện thoại) và tăng cường bảo mật ở tầng database.
- **Phạm vi dự kiến:**
  - Tạo bảng `ai_chat_sessions` trên Supabase (chỉ môi trường thí nghiệm/đồ án trước khi trích sang `master`) gồm `id`, `staff_id`, `account_key`, `title`, `messages` (JSONB), `updated_at`, bật RLS chặt theo từng tài khoản nhân viên.
  - Bổ sung API `/api/ai/sessions` (`GET`, `POST`, `DELETE`) xác thực phiên đăng nhập server-side và lưu trữ/khôi phục các phiên chat.
  - Giữ lớp cache cục bộ `localStorage` theo `accountKey` để mở cửa sổ chat tức thì, tự động đồng bộ nền với Supabase và dọn sạch cache cục bộ khi đăng xuất.

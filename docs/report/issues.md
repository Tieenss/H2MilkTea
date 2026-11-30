# Danh sách vấn đề & sai lệch phát hiện (Issues — Phase 0)

> Tuân thủ Luật 2.3: **Không sửa mã nguồn ứng dụng.** Mọi sai lệch giữa báo cáo và code hoặc lỗi bảo mật/schema phát hiện được ghi lại tại đây để chủ dự án quyết định và đảm bảo báo cáo mô tả trung thực code hiện tại.

---

## 1. Lỗi / Hạn chế trong mã nguồn phát hiện khi đối chiếu (KHÔNG tự ý sửa)

1. **Lưu mật khẩu văn bản thuần (plaintext) trong `public."DSNV".password` (V9):**
   - Vị trí: `supabase/staging_schema_init.sql:35`, `src/app/api/auth/create-user/route.ts:30`, `src/app/api/auth/change-password/route.ts:122`, `src/app/api/auth/forgot-password/route.ts:688`.
   - Mô tả: Hệ thống đồng bộ mật khẩu sang Supabase Auth nhưng vẫn ghi mật khẩu plaintext vào cột `DSNV.password`. Cần nêu trung thực trong mục hạn chế thiết kế của Chương 4/5.

2. **Thiếu xác thực/phân quyền trên 3 API route nhạy cảm (V8):**
   - `GET /api/backup/export` (`src/app/api/backup/export/route.ts:7-9`): dùng `createAdminSupabaseClient()` xuất toàn bộ 14 bảng dữ liệu mà không kiểm tra `getAuthenticatedStaff` hay quyền Admin.
   - `POST /api/auth/create-user` (`src/app/api/auth/create-user/route.ts:40`): tạo tài khoản Supabase Auth + ghi `DSNV` bằng `createAdminSupabaseClient()` mà không kiểm tra `getAuthenticatedStaff` / `isAdmin`.
   - `POST /api/ai/inventory-helper` (`src/app/api/ai/inventory-helper/route.ts`): gọi Gemini API không kiểm tra `getAuthenticatedStaff`.

3. **Fallback cookie `authToken` quá rộng (V8):**
   - Vị trí: `src/lib/supabase/server.ts:161-168`.
   - Mô tả: Nếu tồn tại bất kỳ cookie `authToken` khác rỗng nào (khi chưa có session Supabase Auth), `getAuthenticatedStaff` trả về tài khoản mặc định `{ id: 'staff_pos', role: 'Thu ngân' }`. Cần phản ánh đúng trong phần đánh giá bảo mật/hạn chế.

4. **Sai lệch tên cột `DSNV` trong RLS policy của `ai_audit_logs`:**
   - Vị trí: `supabase/migrations/202610180006_ai_audit_logs.sql:34-44` so với `supabase/staging_schema_init.sql:32-40`.
   - Mô tả: Policy tham chiếu `"DSNV"."IDNV"`, `"DSNV"."Username"`, `"DSNV"."Vai trò"`, trong khi bảng `DSNV` thực tế dùng `"username"` và `"Phân quyền"`. (Hiện các API Next.js dùng Service Role / `getStaffRole` nên không vướng ở runtime, nhưng policy RLS này không khớp tên cột).

5. **Rate limit QR lưu trong bộ nhớ tiến trình (V7):**
   - Vị trí: `src/lib/qr/token.ts:6-8`.
   - Mô tả: Dùng `Map` in-memory nên không chia sẻ trạng thái giữa các instance serverless trên Vercel.

---

## 2. Sai lệch nội dung trong bản báo cáo gốc V3

1. **Số liệu kiểm thử lỗi thời (V1):** V3 ghi 39 tệp / 283 ca (và còn sót dòng nháp 37 tệp / 266 ca), thực tế `npm test` hiện là **41 tệp / 293 ca**.
2. **Số lượng API route (V8):** V3 ghi 26 API route, thực tế repo có **35 API route** (30 `app/api` + 5 `pages/api`).
3. **Số sản phẩm (V10):** V3 ghi lẫn cả 53 và 139; seed và STAGING đều là **53 món / 11 nhóm**.
4. **Đánh giá AI (V3, V4, V5):** V3 gọi 55/55 là độ chính xác tổng quát và nêu 0,29 ms cạnh LLM; thực tế 55 câu là bộ `synthetic` chạy local (không gọi Gemini), `ai_audit_logs` trên STAGING mới có 2 bản ghi.
5. **Từ điển dữ liệu Bảng 4.7–4.21 (V12):** Sai nhiều kiểu dữ liệu (`jsonb` ghi thành `TEXT`, `_RowNumber` kiểu `text` ghi thành `INTEGER`) và ghi `NOT NULL`/`FK` không có trong SQL.
6. **Cấu trúc & mục lục:** Thiếu nội dung mục 1.3.4 và Bảng 1.1 dù có trong mục lục; Bảng 4.22 ở mục lục ghi sai trang 8; còn sót ghi chú làm việc, từ cấm, biến thể tên hệ thống và nội dung lặp giữa các chương.
7. **Mâu thuẫn ngưỡng NFR:** Mục 2.4.2 và Bảng 4.23 dùng hai bộ ngưỡng khác nhau (`< 5 ms` vs `p50 < 10 ms`).

---

## 3. Các mục cần chủ dự án hỗ trợ / quyết định thêm

- **Dữ liệu thô thực nghiệm Trước/Sau, phiếu SUS và thông tin khảo sát (2.2.2):** hiện chưa có trong `docs/report/source/raw/`.
- **Ảnh chụp màn hình:** sẽ rà soát chi tiết ở Phase 3 để liệt kê ảnh nào cần làm mờ thông tin nhạy cảm hoặc chụp lại.
- **Mục 5.1.1 (kết quả thực tập):** giữ nguyên theo luật 2.5; đề xuất chủ dự án cân nhắc bổ sung thêm các đầu việc thực tập cụ thể tại công ty nếu được phép.
- **Tài liệu tham khảo:** chủ dự án kiểm tra lại thông tin xuất bản (năm, trang, DOI) của các nguồn ứng viên ở Phase 4.

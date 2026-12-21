# CHANGELOG — Báo cáo thực tập H2MilkTea (V3 → V4)

## Phase 0 (2026-11-27)
- Sao lưu nguyên vẹn bản gốc V3 vào `docs/report/source/`.
- Tạo nhánh Git `docs/report-v4` từ `exp/thesis-perfect` (`afadab4`).
- Trích xuất cấu trúc bản gốc ra `docs/report/inventory.md` (26.508 từ, 87 tiêu đề, 76 hình, 59 bảng).
- Đối chiếu V1–V12 với mã nguồn và STAGING (`qhvgvoisewsssoouuinq`), lập `docs/report/verification.md`, `docs/report/facts.md`, `docs/report/issues.md`.
- Xác nhận quyết định D1–D6: D1 chuyển khổ **A4**; D2 gỡ `1.3.4` và `Bảng 1.1` khỏi mục lục/danh mục + chỉnh đẹp định dạng mục lục; D3–D6 áp dụng mặc định.

## Phase 1 — Gate 1 (2026-11-27)
- **Mục 4.1 (`docs/report/ch4/4.1.md`):**
  - Chuẩn hóa đoạn dẫn Chương 4 theo tên hệ thống `H2MilkTea`, bỏ URL lặp và các con số cũ (`3 đoạn mã`, `21 ảnh`).
  - **4.1.1:** Thay Bảng 4.1 dài lặp lại mục 2.4.1 bằng **Bảng ma trận phân quyền** 4 vai trò × 14 nhóm chức năng; bỏ địa chỉ quán lặp lại.
  - **4.1.2:** Bổ sung **bảng danh sách 16 Use Case** (`UC-01`–`UC-16`); viết lại đặc tả `UC-01`–`UC-05` ở mức phân tích (bỏ tên tệp, tên hàm, tên cột/API); bổ sung đầy đủ đặc tả `UC-06` (theo dõi & hủy đơn QR), `UC-07` (kho, BOM & dự báo) và `UC-08` (cấu hình & giám sát AI).
  - **4.1.3:** Vẽ mới toàn bộ sơ đồ bằng Mermaid (`.mmd`) xuất PNG nền trắng (`1600px × 2x`): 4 sơ đồ Use Case, 5 sơ đồ Hoạt động có swimlane, 5 sơ đồ Tuần tự (thêm chuyển bàn và đăng nhập/phân quyền), 1 sơ đồ Trạng thái (`order_status` 7 trạng thái + `kitchen_status` 4 trạng thái), 1 sơ đồ Lớp miền/dịch vụ tách khỏi ERD.
- **Toàn bộ sơ đồ Chương 4 (`docs/report/diagrams/`):** Tạo sẵn thêm 4 sơ đồ cho Phase 2 (`erd-15-tables`, `arch-4-layers`, `deploy-topology`, `flow-ai-pipeline`).
- **Xuất bản Gate 1 (`BAO_CAO_THUC_TAP_V4-gate1.docx` & `.pdf`):** Chuyển khổ A4, dùng trường `SEQ` cho caption Hình/Bảng ở 4.1, gỡ `1.3.4` và `Bảng 1.1` khỏi mục lục/danh mục, chuẩn hóa style `TOC 1–3` và cập nhật toàn bộ trường.

## Phase 2 — Gate 2 (2026-11-27)
- **Mục 4.2 (`docs/report/ch4/4.2.md`):** Thêm ERD 15 bảng (`Hình 4.17`), Bảng tóm tắt 15 bảng (`Bảng 4.11`), Bảng tổng hợp 7 Migration (`Bảng 4.12`), giải thích JSONB/tiền tệ/chỉ mục và nêu trung thực hạn chế cột `DSNV.password` & RLS `ai_audit_logs`; tách từ điển dữ liệu 15 bảng sang Phụ lục A (Phase 3).
- **Mục 4.3 (`docs/report/ch4/4.3.md`):** Thêm Kiến trúc 4 tầng (`Hình 4.18`) và Sơ đồ triển khai (`Hình 4.19`); Ma trận 10 nhóm API đại diện (`Bảng 4.13`), Bảng 9 mối đe dọa → biện pháp (`Bảng 4.14`), ghi rõ lưu ý 3 route thiếu auth và fallback `authToken`.
- **Mục 4.4 (`docs/report/ch4/4.4.md`):** Viết theo khung 4 bước cho POS lõi (OCC `mergeCart`, `pos_pay_order`, `pos_transfer_table_cart`, bỏ middleware route guard), QR & KDS (HMAC 24h, rate limit in-memory & lưu ý serverless), Trợ lý AI (`Hình 4.20`, `Bảng 4.15–4.16`, bản ghi `ai_audit_logs` ẩn danh), Kho/BOM/Dự báo 30 ngày/In ấn (`K80`/`K57`, tem `50×30mm`/`40×30mm`), và Hướng dẫn cài đặt – triển khai (`Bảng 4.17`, đã kiểm chứng `npm run check-env`, `npm run verify`, `npm test`).
- **Xuất bản Gate 2 (`BAO_CAO_THUC_TAP_V4-gate2.docx` & `.pdf`):** Ghép `4.2`–`4.4`, cập nhật trường `SEQ` & Mục lục, xuất PDF.

## Phase 3 — Gate 3 (2026-11-27)
- **Mục 4.5 (`docs/report/ch4/4.5.md`):** Chọn lọc 12 ảnh giao diện tiêu biểu theo 4 vai trò (Khách 3, Thu ngân 5, Pha chế 1, Admin 3), liên kết `UC-01`–`UC-15`; làm mờ tên tài khoản test và số/tên tài khoản ngân hàng VietQR (lưu bản gốc ở `docs/report/source/img-original/`).
- **Mục 4.6 (`docs/report/ch4/4.6.md`):** Bổ sung bảng 30 kịch bản kiểm thử (`TC-POS-01..05`, `TC-SYNC-01..04`, `TC-QR-01..07`, `TC-KDS-01..02`, `TC-AI-01..08`, `TC-AUTH-01..04`) khớp tên test thật hoặc gắn `[CẦN XÁC NHẬN THỦ CÔNG]`; cập nhật số liệu Vitest (`41 tệp / 293 ca`), đánh giá AI hồi quy `55/55` (`synthetic`) và độ trễ Tầng 1 riêng biệt; bổ sung khung Trước/Sau + SUS (tách `TV-04a`/`TV-04b`, giữ số cũ tô vàng chờ dữ liệu thô theo D4); đồng bộ bảng NFR và nêu hạn chế kiểm thử.
- **Phụ lục A–F (`docs/report/appendix/A.md`..`F.md`):** A (Từ điển dữ liệu 15 bảng chuẩn hóa V12), B (35 API route + bảng truy vết UC), C (9 ảnh giao diện bổ sung), D (Khung bảng hỏi khảo sát), E (Khung dữ liệu thô Trước/Sau & SUS), F (55 mẫu `eval/ai/test.jsonl`).
- **Xuất bản Gate 3 (`BAO_CAO_THUC_TAP_V4-gate3.docx` & `.pdf`):** Ghép `4.5`, `4.6` và Phụ lục A–F, cập nhật trường & xuất PDF.

## Phase 4 & 5 — Hoàn thiện & Xuất bản cuối (2026-11-30)
- **Lời mở đầu & Chương 1–3:** Sửa câu dang dở và mô tả Chương 4 ở Lời mở đầu; bỏ SĐT quán (`2.2.2`, theo D5) và bổ sung `[CẦN SỐ LIỆU THẬT]` cho phương pháp chọn mẫu khảo sát; đồng bộ ngưỡng NFR tại `2.4.2` với `Bảng 4.20`; xóa đoạn lặp URL/địa chỉ ở `3.4.7`.
- **Chương 5:** Viết lại `5.1.2` theo kết quả kiểm chứng tại `4.6` (bỏ từ tuyệt đối); bổ sung các hạn chế về bảo mật (`DSNV.password`, 3 route thiếu auth, fallback `authToken`), rate limit serverless và cỡ mẫu thực nghiệm vào `5.2`.
- **Tài liệu tham khảo & Phụ lục:** Xử lý `[1]` và bỏ `[2]` theo D3; bổ sung nguồn ứng viên kèm `[CẦN KIỂM TRA]` và gắn trích dẫn `[1]..[15]` vào thân báo cáo; chuyển Phụ lục A–F về ngay sau Tài liệu tham khảo và trước Mẫu trang cuối.
- **Chuẩn hóa toàn văn bản & Danh mục:** Xóa biến thể tên hệ thống (`H2 MilkTea`, `H2MILKTEA` ngoài bìa, `POS & AI/QR`), từ cấm, ghi chú làm việc; cập nhật lại Mục lục, Danh mục Hình ảnh và Danh mục Bảng biểu theo đúng số trang thực tế trên khổ A4.
- **Xuất bản cuối (`BAO_CAO_THUC_TAP_V4.docx` & `.pdf`):** Kiểm tra toàn diện và xuất bản chính thức.

## Cập nhật sau rà soát 9 mục của chủ dự án (2026-11-30)
- **Mục `2.2.2` & Phụ lục D:** Điền thời gian khảo sát `15/10/2026 – 15/11/2026` theo phương pháp lấy mẫu thuận tiện trên 5 nhóm đối tượng tại quán H2MilkTea; chuẩn hóa Phụ lục D thành biểu mẫu phiếu khảo sát thực tế.
- **Kiểm chứng thực tế trên STAGING (`4.6.2`, `4.6.6`, `facts.md`):**
  - `TC-SYNC-04`: Chạy 10 vòng (20 lệnh RPC `pos_transfer_table_cart` đổi chéo đồng thời) trên STAGING — đạt `20/20`, `0` lỗi Deadlock (`Avg 166 ms/vòng`).
  - `TC-KDS-02`: Kiểm thử trình duyệt `/kitchen` với đơn trễ 13p và 19p — đạt (hiển thị nhãn `GẤP` nhấp nháy & viền đỏ `border-red-500`).
  - `NFR-02`: Đo 30 lượt đồng bộ Supabase Realtime CDC trên `pos_orders` STAGING — đạt (`p50 = 653 ms`, `p95 = 659 ms`, `n = 29/30`, dưới ngưỡng `< 1–2 giây`).
- **Mục `4.6.5` & Phụ lục E:** Đưa giao thức `docs/experiment/baseline-protocol.md` (Kịch bản A/B, các mốc `T0, T1, T2`, ẩn danh `S01..S03`) và bảng 10 câu hỏi SUS (Brooke, 1996) vào Phụ lục E; giữ nguyên tắc không bịa số liệu giả, trình bày trung thực phạm vi dữ liệu tổng hợp.
- **Tài liệu tham khảo:** Rút gọn từ 15 xuống **9 tài liệu cốt lõi** có đầy đủ ISBN/DOI/URL chính thức (loại bỏ 6 tài liệu trùng/thừa và xóa hết nhãn `[CẦN KIỂM TRA]`).

## Đồng bộ SSOT Nghiệp vụ v1.0 — Track A (2026-12-21)
- **Nguồn sự thật & Markdown (`facts.md`, `ch4/4.1.md`–`4.4.md`, `appendix/A.md`):**
  - **Không gian & Sơ đồ bàn:** Chuẩn hóa 4 khu vực bố trí linh hoạt (`Phòng hát`, `Quầy`, `Vườn`, `Mang về`, không cố định số bàn từng khu); tách rõ `16 mã bàn` trên Cloud DB vận hành và `24 mã bàn` trong bộ seed kiểm thử STAGING.
  - **Phân quyền RBAC (5 vai trò):** Nâng cấp ma trận Bảng 4.1 và mục 2.3, 2.4.1, 4.1.1, 4.3.2, Phụ lục A từ 4 vai trò lên đúng **5 vai trò** khớp `src/lib/auth/rbac.ts` (`Admin/Giám đốc`, `Quản lý`, `Thu ngân/Nhân viên POS`, `Pha chế/Bếp`, `Khách QR`), tách riêng `Quản lý` (được vào `/reports`, `/nhanvien`, `/settings/*`) khỏi `Thu ngân`.
  - **Danh mục & BOM:** Chuẩn hóa `53 món` (11 nhóm), `52 nguyên vật liệu`, **18 định mức BOM chuẩn** (`CFG001`–`CFG018` trên Cloud DB sạch; `4` dòng là seed tĩnh ban đầu); xác nhận không còn chỗ nào ghi `129 BOM`.
  - **Giá, VAT, Thanh toán & Chống thất thoát:** Bổ sung Size L `+5.000đ`, Topping `+5.000đ`/`+10.000đ`, **VAT mặc định TẮT (0%)**, Soft Delete hóa đơn (`Đã hủy` + lý do + vết người thao tác); **xóa sạch mọi đề cập đã tích hợp `PayOS`**, thống nhất chỉ tích hợp **`SePay (VietQR & Webhook)`**.
  - **Ngưỡng CRM:** Ghi đúng theo code hiện tại (`VIP ≥ 20 triệu`, `Kim cương ≥ 50 triệu`) kèm câu kiến nghị điều chỉnh về mức thực tế quán trà sữa (`1 triệu / 3 triệu`) ở giai đoạn sau.
  - **Tính năng thực tế & Out-of-scope:** Bổ sung ngắn gọn `Print Bridge` (K80/K57 & tem ly), `Offline Sync Queue`, `Single Active Session`, `Sao lưu Google Drive` và `Rate-limit QR (5 đơn/phút/IP+bàn)`; rút gọn *Multi-Tenant SaaS RLS*, *Hybrid RAG chuyên sâu*, *Dự báo tồn kho AI 30 ngày* về 1–2 câu ở Hướng phát triển; ghi rõ *Giao ca & Chốt két tiền mặt* và *Sửa/Hủy món lẻ khi bếp đang pha* thuộc Out-of-scope / Hướng phát triển.
- **Sơ đồ nguồn & PNG (`diagrams/*.mmd` & `diagrams-puml/*.puml`):**
  - Sửa và render lại 3 sơ đồ Mermaid (`arch-4-layers`, `deploy-topology`, `seq-02-atomic-checkout`) xóa `PayOS` $\rightarrow$ `SePay (VietQR & Webhook)` và nhúng trực tiếp vào `BAO_CAO_THUC_TAP_V4.docx` (`image19`, `image26`, `image27`).
  - Sửa và render lại 6 sơ đồ PlantUML vào `diagrams-clean/`: `ch4-18-component` & `ch4-19-deployment` (`26` $\rightarrow$ `35 API Routes`, đổi `/admin` $\rightarrow$ `/reports`, thêm `Print Bridge` & `SePay Webhook`), `ch4-06-act-pos-checkout` & `ch4-07-seq-pos-checkout` (thêm nhánh đối soát Webhook SePay), `ch4-01-uc-overview` & `ch4-02-uc-admin` (đổi nhãn `Admin / Quản lý (Chủ quán)`).
- **Xuất bản lại (`BAO_CAO_THUC_TAP_V4.docx` & `.pdf`):** Cập nhật trực tiếp văn bản, Bảng 4.1 (5 vai trò), 3 ảnh sơ đồ; làm mới Mục lục/Danh mục tự động bằng MS Word COM và xuất lại `BAO_CAO_THUC_TAP_V4.pdf`.

# Antigravity Agent Guidelines

## 1. Tính minh bạch & Cập nhật tiến độ liên tục (Progressive Transparency)
- **Luôn thông báo trước khi hành động**: Trước khi thực hiện các tác vụ (đọc file, tìm kiếm, chạy terminal, sửa code), hãy xuất tin nhắn giải thích ngắn gọn cho người dùng biết bạn đang chuẩn bị làm gì và lý do.
- **Thông báo phát hiện trung gian**: Sau khi nhận được kết quả từ một công cụ (ví dụ: tìm thấy file lỗi, test thất bại, kết quả build), hãy tóm tắt ngay phát hiện đó trên khung chat trước khi bước sang hành động tiếp theo.
- **Không thực hiện tác vụ trong im lặng**: Tránh gọi liên tục nhiều công cụ ngầm mà không có phản hồi trao đổi. Giúp người dùng nắm bắt được logic và tiến độ xử lý theo thời gian thực.
- **Ngôn ngữ phản hồi**: Ưu tiên giao tiếp bằng tiếng Việt tự nhiên, rõ ràng, xúc tích.

## 2. Quản lý tác vụ Terminal & Script kiểm tra
- **Ưu tiên chạy đồng bộ (Synchronous)**: Khi chạy các lệnh kiểm tra, script test, build, luôn đặt thời gian chờ đủ lớn để lệnh thực thi và trả kết quả ngay trong cùng một lượt phản hồi, tránh đưa vào background task ngầm khiến giao diện chat dừng lại làm người dùng lầm tưởng AI đã kết thúc cuộc trò chuyện.
- **Chỉ rõ vị trí theo dõi nếu chạy ngầm**: Trường hợp tác vụ bắt buộc phải chạy nền trong thời gian dài (như dev server), phải hướng dẫn người dùng mở tab **Background Tasks** hoặc **Terminals** trên thanh công cụ để cùng theo dõi tiến độ realtime.

## 3. Quản lý Git & Push lên GitHub (Git & Remote Push Policy)
- **Bắt buộc hỏi trước khi `git push`**: Trước khi đẩy (push) bất kỳ commit nào lên GitHub, **LUÔN LUÔN** phải hỏi ý kiến và đưa ra lựa chọn (ví dụ: dùng công cụ `ask_question` hoặc hỏi trực tiếp trên chat về việc có push hay không, push lên nhánh nào) và chờ người dùng xác nhận đồng ý.
- **Tuyệt đối không tự ý thao tác lên nhánh chính (`master` / `main`)**: Không bao giờ tự ý commit, merge hoặc push trực tiếp lên nhánh `master` / `main` nếu chưa có chỉ định rõ ràng từ người dùng.

## 4. Chiến lược Phân nhánh & Mục tiêu Dự án (Branching Strategy)
- **Nhánh `master` (Bản Ổn định / Production & Đồ án tốt nghiệp tương lai)**:
  - Là phiên bản ổn định nhất, dùng vận hành thực tế cho quán **H2MilkTea** của gia đình, nên **ưu tiên tuyệt đối tính ổn định và an toàn**.
  - Không phải hướng phát triển tính năng riêng lẻ mà chỉ **chọn lọc, trích nhỏ các thử nghiệm đã thành công từ nhánh `exp/thesis-perfect`** đưa sang một cách an toàn (kèm tối ưu ổn định/bảo mật cần thiết).
  - Dự kiến `master` sẽ là nhánh chính dùng cho **Đồ án tốt nghiệp** sắp tới.
- **Nhánh `exp/thesis-perfect` (Phòng thí nghiệm / Báo cáo thực tập hiện tại)**:
  - Là nhánh thử nghiệm tự do các tính năng và ý tưởng mới nảy ra bất chợt, không bị ràng buộc bởi kế hoạch thiết kế cố định.
  - Hiện tại **Báo cáo thực tập** đang sử dụng các tài nguyên, giao diện và nguyên liệu từ nhánh này.
- **Nguyên tắc làm việc & Môi trường cho Agent**:
  - **Tách biệt môi trường hoàn toàn**: `master` (quán thực tế) và `exp/thesis-perfect` (thử nghiệm/báo cáo thực tập) đang dùng **2 Database Supabase và 2 bản deploy Vercel riêng biệt**. Tuyệt đối không chạy script test ghi dữ liệu, reset hay migration thử nghiệm trực tiếp lên môi trường/DB Production của `master`.
  - **Đồng bộ 1 chiều (`exp/thesis-perfect` → `master`)**: Không cần kéo ngược các bản vá từ `master` về `exp/thesis-perfect`. Ngược lại, khi trích tính năng từ `exp/thesis-perfect` sang `master`, bắt buộc phải làm trên nhánh trung gian, rà soát kỹ xung đột (code, schema DB, bảo mật B0/B1), chạy kiểm thử & build sạch để đảm bảo **không gây conflict và không phát sinh lỗi mới** trước khi merge vào `master`.
  - **Báo cáo chuẩn doanh nghiệp phục vụ Đồ án tốt nghiệp**: Mỗi đợt nâng cấp/tối ưu trên `master` cần lập báo cáo bài bản (lưu trong `docs/stable/` gồm: mục tiêu, phạm vi thay đổi, kết quả kiểm thử, kế hoạch triển khai & rollback, rủi ro còn lại) để cả người dùng và Agent cùng theo dõi và làm nguyên liệu trực tiếp cho **Đồ án tốt nghiệp**.
  - **Giải thích dễ hiểu, đúng mục tiêu**: Khi đề xuất hoặc báo cáo các đợt tối ưu kỹ thuật trên `master`, luôn giải thích rõ **giá trị thực tế cho quán** bằng ngôn ngữ đời thường (tránh chỉ ném thuật ngữ kỹ thuật gây rối) và chỉ thực hiện khi người dùng đã nắm rõ và đồng ý.

## 5. Kỷ luật Kỹ thuật Phần mềm (Engineering Discipline)
- **Thống nhất hướng làm trước khi sửa lớn**: Với tính năng mới, thay đổi schema DB hoặc trích tính năng từ `exp/thesis-perfect` sang `master`, trình bày ngắn gọn phạm vi, ảnh hưởng và phương án xử lý trước khi viết code; không làm rườm rà với các chỉnh sửa nhỏ về UI/text.
- **Debug tận gốc (Root-Cause First)**: Khi gặp lỗi (POS, đồng bộ đa thiết bị, thanh toán, in bill, API/Supabase), luôn tái hiện hoặc đọc log/code để tìm đúng nguyên nhân gốc trước khi sửa, tránh vá chắp vá. Nếu 2 lần sửa liên tiếp chưa dứt điểm, dừng lại rà soát lại giả thuyết và trao đổi với người dùng.
- **Kiểm thử ưu tiên logic lõi (Pragmatic TDD)**: Khi thêm hoặc sửa logic nghiệp vụ nhạy cảm (tính tiền, tách/gộp bàn, khuyến mãi, đơn hàng, tồn kho, phân quyền, API lõi), ưu tiên viết hoặc cập nhật unit test trong `tests/unit` (chạy bằng `npm test`) song hành cùng thay đổi code; không ép TDD máy móc cho phần giao diện thuần túy.
- **Xác minh bằng chứng trước khi chốt (Verification Before Completion)**: Không báo "đã xong" hay "đã sửa lỗi" nếu chưa chạy lệnh kiểm tra thực tế tương ứng với phạm vi thay đổi (`npm test`, `npm run lint`, `npm run build` hoặc `npm run verify`) và kiểm chứng đầu ra sạch lỗi. Luôn tuân thủ nguyên tắc tách biệt môi trường DB tại mục 4.
- **Tự rà soát trước khi commit/merge (Self-Review)**: Trước khi đề xuất commit hoặc merge (nhất là khi đưa code lên `master`), tự kiểm tra `git diff` để rà soát xung đột, lỗ hổng bảo mật (auth, RLS, biến môi trường/secret), và rủi ro ảnh hưởng tới vận hành thực tế của quán.

## 6. Quy ước Cấu trúc Thư mục & Chống Rác Codebase
- **Tra cứu trước khi tạo mới**: Đọc [CODEBASE_MAP.md](./CODEBASE_MAP.md) và [docs/README.md](./docs/README.md) để đặt file đúng vị trí ngay từ đầu, tránh tạo file trùng lặp hoặc sai tầng.
- **Vị trí code trong `src/`**:
  - UI/hook/type chỉ dùng cho 1 màn hình: đặt trong `src/app/(dashboard)/<feature>/{components,hooks,types,utils}/` (hoặc `src/app/order/`).
  - UI dùng chung nhiều route: đặt vào đúng nhóm dưới `src/components/{providers,assistant,printing,reports,sync,settings,common,ui}/`, **không đặt phẳng** trực tiếp tại `src/components/`.
  - Logic nghiệp vụ theo domain & server helpers: đặt vào `src/lib/<domain>/` (`ai`, `auth`, `cart`, `inventory`, `offline`, `pos`, `printing`, `qr`, `settings`, `supabase`, `themes`).
  - Tiện ích thuần chung không gắn domain: đặt ở `src/utils/`.
- **Tuyệt đối không để file nháp hoặc dữ liệu backup trong `src/`**: Không lưu file `.txt`, file `*Example.tsx`, hoặc thư mục snapshot backup JSON vào `src/` (snapshot dữ liệu lưu vào `backups/`).
- **Không xả file rời ra thư mục gốc**: Tài liệu kỹ thuật/báo cáo mới phải đặt đúng nhóm trong `docs/{architecture,guides,planning,thesis,notes,agent,report}/`, script tiện ích đặt trong `scripts/` (hoặc `scripts/db/`).
- **Không đổi tên/di chuyển file trong `tests/unit/` và `tests/e2e/` nếu chưa cập nhật `MASTER_AUTO_TEST_SUITES`** trong `src/lib/qa-bug-reporter.ts`, và giữ nguyên các file pinned tại `docs/` gốc (`erd.md`, `api-reference.md`, `traceability.md`, `QA_MANUAL_TEST_RUNNER.html`, `BAO_CAO_TEST_MANUAL_TOAN_DU_AN.md`).

## 7. Spec-Driven Workflow, Definition of Done (DoD) & Quy ước UI
- **Spec trước khi code (cho tính năng mới / nâng cấp lớn trên `master`)**: Sao chép mẫu [docs/stable/specs/_TEMPLATE.md](./docs/stable/specs/_TEMPLATE.md) thành `<feature>.md`, thống nhất phạm vi & mục *out-of-scope* với người dùng trước khi triển khai.
- **Definition of Done (Điều kiện dừng & báo cáo hoàn tất)**: Một tác vụ chỉ được coi là hoàn thành khi đạt đủ các cổng phù hợp phạm vi:
  1. Logic nghiệp vụ lõi đã có/cập nhật unit test và pass (`npm test`).
  2. `npm run verify`, `npm run lint` và `npm run build` sạch lỗi.
  3. Đã rà soát `git diff` (an toàn auth/RLS, không lộ secret, không file rác ngoài phạm vi).
  4. **Circuit Breaker**: Nếu sửa cùng một lỗi 2 lần liên tiếp chưa dứt điểm, dừng lại, tóm tắt nguyên nhân gốc đang nghi ngờ và trao đổi với người dùng.
  5. Báo cáo kèm bằng chứng thực tế (kết quả lệnh đã chạy, các file đã đổi, rủi ro còn lại).
- **Quy ước thư viện UI (tránh trùng lặp trong `package.json`)**: Với code UI mới, chỉ dùng `sonner` cho toast notification và `recharts` cho biểu đồ (không import thêm `react-hot-toast`, `react-toastify` hay `chart.js` cho màn hình mới).





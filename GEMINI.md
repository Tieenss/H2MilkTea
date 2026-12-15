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



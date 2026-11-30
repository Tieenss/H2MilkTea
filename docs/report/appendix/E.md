# Phụ lục E. Giao thức bấm giờ thực nghiệm Trước/Sau và thang đo SUS

Phụ lục này trình bày cấu trúc biểu mẫu thu thập dữ liệu bấm giờ theo giao thức `docs/experiment/baseline-protocol.md` và bảng 10 câu hỏi tiêu chuẩn của thang đo khả dụng hệ thống SUS [7] áp dụng tại mục 4.6.5.

## E.1. Biểu mẫu ghi nhận thời gian thao tác (`baseline-template.csv`)

Các cột ghi nhận chuẩn cho mỗi lượt đo (nhân viên được mã hóa ẩn danh `S01`, `S02`, `S03`):

| Tên trường | Ý nghĩa ghi nhận | Đơn vị / Định dạng |
|---|---|---|
| `order_id` | Mã lượt đo thực nghiệm | Chuỗi (`EXP-001`...) |
| `staff_code` | Mã ẩn danh người thao tác (không lưu tên thật) | `S01`, `S02`, `S03` |
| `scenario_id` | Mã kịch bản chuẩn (`TV-01`..`TV-06`, Kịch bản A 4 món / B 5 món) | Chuỗi |
| `start_time` (`T0`) | Thời điểm bắt đầu nhận yêu cầu gọi món hoặc đổi bàn | `HH:MM:SS` |
| `items_selected_time` (`T1`) | Thời điểm hoàn tất chọn món và tùy chọn vào giỏ hàng | `HH:MM:SS` |
| `checkout_completed_time` (`T2`) | Thời điểm hoàn tất thanh toán / đẩy đơn xuống KDS | `HH:MM:SS` |
| `input_duration_seconds` | Thời gian nhập liệu giỏ hàng (`T1 − T0`) | Giây |
| `total_duration_seconds` | Tổng thời gian hoàn tất tác vụ (`T2 − T0`) | Giây |
| `error_corrections_count` | Số lần bấm nhầm phải xóa/chọn lại thuộc tính món | Số nguyên |

## E.2. Bảng 10 câu hỏi khảo sát khả dụng hệ thống SUS (Brooke, 1996)

Người dùng chấm điểm từ `1` (*Rất không đồng ý*) đến `5` (*Rất đồng ý*). Công thức quy đổi sang thang 100: `SUS = [Tổng(Q1, Q3, Q5, Q7, Q9 − 1) + Tổng(5 − Q2, Q4, Q6, Q8, Q10)] × 2,5`.

| Câu | Nội dung câu hỏi đánh giá (Việt hóa áp dụng cho H2MilkTea) | Loại câu |
|---|---|---|
| Q1 | Tôi nghĩ rằng mình sẽ muốn sử dụng hệ thống H2MilkTea thường xuyên trong công việc bán hàng/gọi món. | Tích cực (lẻ) |
| Q2 | Tôi thấy hệ thống này phức tạp một cách không cần thiết. | Tiêu cực (chẵn) |
| Q3 | Tôi cảm thấy giao diện hệ thống dễ sử dụng và trực quan. | Tích cực (lẻ) |
| Q4 | Tôi nghĩ mình sẽ cần sự hỗ trợ của người am hiểu kỹ thuật mới có thể dùng được hệ thống này. | Tiêu cực (chẵn) |
| Q5 | Tôi nhận thấy các chức năng chính (POS, duyệt QR, KDS, Trợ lý AI) được tích hợp liền mạch với nhau. | Tích cực (lẻ) |
| Q6 | Tôi thấy có quá nhiều điểm thiếu nhất quán trong cách hiển thị của hệ thống. | Tiêu cực (chẵn) |
| Q7 | Tôi tin rằng phần lớn nhân viên mới hoặc khách tại quán có thể học cách dùng hệ thống rất nhanh. | Tích cực (lẻ) |
| Q8 | Tôi thấy các thao tác trên hệ thống rườm rà và gây lúng túng. | Tiêu cực (chẵn) |
| Q9 | Tôi cảm thấy tự tin và yên tâm (không sợ bấm nhầm mất đơn/trùng đơn) khi thao tác trên hệ thống. | Tích cực (lẻ) |
| Q10 | Tôi đã phải ghi nhớ quá nhiều quy tắc trước khi có thể bắt đầu thao tác được trên hệ thống. | Tiêu cực (chẵn) |

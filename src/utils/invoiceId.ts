/**
 * Sinh mã hóa đơn chuẩn chung toàn hệ thống H2 MilkTea:
 * Định dạng: HDYYMMDD-HHMM-RRR (ví dụ: HD261215-0905-412)
 * - Ngắn gọn, dễ đọc, dễ tra cứu trên màn hình Đơn hàng (/orders)
 * - Chứa dấu thời gian thực theo giờ địa phương + 3 chữ số ngẫu nhiên chống trùng
 * - Tương thích hoàn toàn với regex đối soát chuyển khoản SePay VietQR
 */
export function generateStandardInvoiceId(date: Date = new Date()): string {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `HD${yy}${mm}${dd}-${hh}${min}-${rand}`;
}

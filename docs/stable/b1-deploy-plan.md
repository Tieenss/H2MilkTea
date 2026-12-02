# Kế hoạch Triển khai Production — `feature/b1-pos-rpc` (B1)

> **Lưu ý an toàn:** Tuyệt đối **KHÔNG** chạy migration lên Production trước khi hoàn tất nghiệm thu trên Staging và chọn khung giờ ngoài giờ bán hàng.

---

## 1. Chuẩn bị & Backup Production (Bắt buộc trước mọi thay đổi)

1. Mở **Supabase Dashboard** của project Production → **Database → Backups** → tạo manual snapshot (hoặc chạy `npm run db:backup` với cấu hình backup an toàn ngoài giờ phục vụ).
2. Xác nhận 2 file SQL đã sẵn sàng trong repo:
   - Migration: `supabase/migrations/202612020001_pos_rpc_b1_hardening.sql`
   - Rollback: `supabase/rollbacks/202612020001_pos_rpc_b1_hardening.down.sql`

## 2. Thứ tự triển khai (Zero-Downtime, Ngoài giờ bán)

1. **Bước 1 — Áp Migration SQL ngoài giờ bán hàng:**
   - Mở **Supabase SQL Editor** trên Production (ngoài giờ cao điểm/sau chốt ca).
   - Chạy `supabase/migrations/202612020001_pos_rpc_b1_hardening.sql` (chỉ thay thế định nghĩa 2 hàm `public.pos_pay_order` và `public.pos_transfer_table_cart`, **không** làm rớt bảng hay khóa dài hạn dữ liệu lịch sử).
   - *Lưu ý tương thích:* Nhánh `feature/b1-pos-rpc` cũng chịu được cả RPC bản cũ (nếu chưa có `settled_tracking_tokens`, API ghi nhận cảnh báo `console.warn` và vẫn trả kết quả thành công), nên quá trình chuyển tiếp deploy giữa app và DB không gây gián đoạn.
2. **Bước 2 — Deploy ứng dụng (`feature/b1-pos-rpc`):**
   - Deploy code Next.js lên môi trường Production (Vercel).
   - Theo dõi server logs để xác nhận các giao dịch đều đi qua `[pos/checkout] executionPath=rpc` và `[pos/transfer-table] executionPath=rpc`.

## 3. Kiểm tra nhanh sau Deploy (Smoke Test)

- [ ] **Thanh toán đơn tại bàn (1 máy):** Hóa đơn lưu vào `HOADON`, `DSBAN` chuyển về `Trống`, `pos_orders` đồng bộ `payment_status='paid'`, `order_status='completed'`, `kitchen_status='served'`.
- [ ] **Thanh toán mang đi (không bàn):** Tạo hóa đơn `'Khách mua về'` thành công, `linked_order_ids` rỗng không lỗi.
- [ ] **Thanh toán liên tiếp cùng 1 bàn:** Mở lại bàn đó gọi món mới và thanh toán lần 2 → tạo hóa đơn thứ 2 hợp lệ.
- [ ] **Chống trùng 2 thiết bị:** Mở cùng 1 bàn trên 2 máy và bấm thanh toán sát nhau → chỉ có đúng **1** hóa đơn được tạo; máy thứ hai nhận `409 ALREADY_SETTLED` và hiển thị thông báo cảnh báo rõ ràng trên UI (không đẩy vào Offline Queue).
- [ ] **Chuyển bàn có đơn KDS:** Chuyển bàn đang có đơn trên `/kitchen` → màn hình KDS hiển thị đúng tên bàn mới (`table_name`).
- [ ] **Trang trạng thái khách (`/order/status`):** Khi thu ngân thanh toán xong, khách thấy đơn chuyển hoàn tất (`completed`/`served`).

## 4. Điều kiện & Quy trình Rollback

**Kích hoạt Rollback ngay lập tức nếu xuất hiện bất kỳ dấu hiệu nào sau đây:**
- Tỷ lệ lỗi `500` ở `/api/pos/checkout` hoặc `/api/pos/transfer-table` tăng bất thường.
- Thu ngân không thanh toán được đơn hợp lệ do báo nhầm `ALREADY_SETTLED` hoặc lỗi SQL từ RPC.
- Màn hình `/kitchen` hoặc `/order/status` bị sai lệch trạng thái sau chuyển bàn/thanh toán.

**Các bước Rollback:**
1. **Rollback ứng dụng (Vercel):** Vào **Deployments** → **Promote to Production** bản deployment ổn định ngay trước đó.
2. **Rollback Database RPC (Supabase SQL Editor):** Chạy toàn bộ nội dung file `supabase/rollbacks/202612020001_pos_rpc_b1_hardening.down.sql` để khôi phục ngay 2 hàm `pos_pay_order` và `pos_transfer_table_cart` về định nghĩa trước đó (`202610180004_pos_core_rpc.sql`).
3. Đối chiếu log hóa đơn phát sinh trong khoảng thời gian sự cố với bản backup bước 1.

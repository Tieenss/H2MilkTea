# Spec: <Tên tính năng / Đợt nâng cấp>

> Copy file này thành `docs/stable/specs/<kebab-case-feature>.md` và duyệt với người dùng **trước khi viết code**.

- **Trạng thái**: `Draft` | `Approved` | `In Progress` | `Done`
- **Nhánh làm việc**: `<tên-nhánh-trung-gian>` (nguồn tham khảo nếu trích từ `exp/thesis-perfect`: `<commit/branch>`)
- **Ngày tạo**: `YYYY-MM-DD`

## 1. Mục tiêu & Giá trị thực tế cho quán
- **Vấn đề cần giải quyết**: ...
- **Giá trị cho vận hành H2MilkTea**: ...

## 2. Phạm vi (Scope)
- **Làm trong đợt này**:
  - ...
- **KHÔNG làm (Out of scope)**:
  - ...

## 3. Thiết kế kỹ thuật ngắn gọn
- **Files / Modules dự kiến chạm tới**:
  - ...
- **Thay đổi Schema DB / RLS / Env** (nếu có):
  - ... *(Tuyệt đối không chạy migration thử nghiệm trực tiếp lên DB Production của `master`)*
- **API / Route / Logic nghiệp vụ nhạy cảm** (tính tiền, tồn kho, phân quyền, PayOS, in bill):
  - ...

## 4. Rủi ro & Kế hoạch Rollback
- **Rủi ro chính**: ...
- **Cách quay lui nhanh nếu lỗi**: ...

## 5. Definition of Done (Tiêu chí nghiệm thu & điều kiện dừng)
- [ ] Unit test liên quan trong `tests/unit/` đã viết/cập nhật và pass (`npm test`).
- [ ] `npm run verify` sạch lỗi.
- [ ] `npm run lint` không phát sinh lỗi mới.
- [ ] `npm run build` pass.
- [ ] Đã tự kiểm tra `git diff` (không lộ secret, không đụng file ngoài phạm vi, không vi phạm RLS/auth).
- [ ] Đã kiểm chứng luồng chính thực tế (hoặc ghi rõ lý do nếu chưa test được E2E/production).
- [ ] *(Nếu sửa UI)* Chỉ dùng `sonner` cho toast và `recharts` cho biểu đồ.

## 6. Bằng chứng kiểm thử & Ghi chú bàn giao (điền khi hoàn thành)
- **Kết quả lệnh kiểm tra**: ...
- **Rủi ro còn lại / việc nên làm tiếp**: ...

# Báo cáo Tiến độ & Quản lý Rủi ro — Đợt 2 (Bản Ổn định `master`)

> **Ngày lập:** 09/12/2026  
> **Hệ thống:** H2MilkTea POS & Đặt món QR (`https://h2milktea.vercel.app`)  
> **Nhánh trung gian:** `feat/wave2-auth-ai-ux` (tách từ `master` tại `b6ff6c4`)  
> **Thay đổi Database:** **Không có** (chỉ thay đổi mã nguồn giao diện & cookie client — zero-downtime)

---

## 1. Mục tiêu & Giá trị Thực tế cho Quán H2MilkTea

Đợt 2 trích lọc an toàn **2 cải tiến đã được kiểm chứng** từ nhánh thử nghiệm `exp/thesis-perfect` sang bản ổn định `master`, tập trung nâng trải nghiệm vận hành thực tế trên điện thoại và máy tính bảng của quán:

1. **Giữ phiên đăng nhập ổn định 30 ngày (trích phần Auth từ `3857f24`):**
   - *Vấn đề cũ:* Cookie `authToken` dùng `SameSite=Strict` và thời hạn mặc định 24 giờ khiến nhân viên thu ngân/pha chế khi mở lại web từ màn hình chính điện thoại hoặc quay lại sau 1 ngày thường bị văng ra màn hình đăng nhập.
   - *Cải tiến:* Nâng thời hạn mặc định `TOKEN_DURATION` lên **30 ngày** (`2592000000 ms`), đổi `authToken` sang `SameSite=Lax` (có `encodeURIComponent`), và bổ sung cơ chế tự đồng bộ lại cookie trong `isAuthenticated()` nếu `localStorage` còn hạn nhưng cookie bị trình duyệt dọn.
   - *Đảm bảo bảo mật B0/HTTP 431:* Không thay đổi luồng xác thực Supabase Auth, không đụng `session_history` trong `app_settings`, không ảnh hưởng các chốt chặn API `401`/`403`.

2. **Bong bóng Trợ lý AI kéo thả mượt & chống trượt trang nền (trích phần AI từ `8595dd9`):**
   - *Vấn đề cũ:* Nút trợ lý AI cho nhân viên (`GlobalAssistant`) và chatbot tư vấn đặt món QR cho khách (`CustomerChatbot`) đôi khi che nút **Thanh toán / Đặt món** trên màn hình điện thoại nhỏ; khi kéo hoặc cuộn có thể làm trượt trang nền.
   - *Cải tiến:* Bổ sung hook dùng chung `useDraggableFloatingBubble.ts` (giới hạn tọa độ trong viewport, phân biệt rõ thao tác kéo và bấm, khóa `touch-action: none` và `overscroll-behavior: none` khi kéo) cho cả `GlobalAssistant` và `CustomerChatbot`.
   - *Lọc sạch thành phần thử nghiệm:* Đã loại bỏ hoàn toàn `QABugReporter` và không đưa thay đổi `src/app/order/layout.tsx` vào `master`.

---

## 2. Phạm vi Tệp Thay đổi

| Tệp | Mục đích |
|---|---|
| `src/config/config.ts` | Nâng `AUTH.TOKEN_DURATION` mặc định từ 1 ngày (`86400000`) lên 30 ngày (`2592000000`). |
| `src/utils/authUtils.ts` | Đổi cookie `authToken` sang `SameSite=Lax` + `encodeURIComponent`; tự đồng bộ lại cookie trong `isAuthenticated()` khi `localStorage` còn hạn. |
| `src/hooks/useDraggableFloatingBubble.ts` | Hook kéo thả bong bóng nổi có giới hạn khung hình (`clampBubblePosition`) và cô lập cuộn trang. |
| `src/app/globals.css` | Thêm lớp `.h2-floating-bubble` (`touch-action: none`) và `html.h2-bubble-dragging` (`overscroll-behavior: none`). |
| `src/components/GlobalAssistant.tsx` | Tích hợp kéo thả mượt và cô lập cuộn cho trợ lý AI nội bộ. |
| `src/app/order/components/CustomerChatbot.tsx` | Tích hợp kéo thả mượt và cô lập cuộn cho chatbot đặt món QR khách hàng. |
| `tests/unit/auth-persistence.test.ts` | 2 unit test kiểm chứng thời hạn 30 ngày, `SameSite=Lax` và tự đồng bộ cookie. |
| `tests/unit/floating-bubbles-ux.test.ts` | 6 unit test kiểm chứng giới hạn tọa độ khung hình và đấu nối CSS/AI bubble. |

---

## 3. Kết quả Kiểm thử Tự động & Build

| Hạng mục kiểm thử | Môi trường | Kết quả |
|---|---|---|
| Kiểm tra toàn vẹn mã nguồn (`scripts/verify-integrity.mjs`) | `feat/wave2-auth-ai-ux` (`377` tệp) | **PASS (`0` cảnh báo)** |
| Unit & Integration Test (`npx vitest run`) | Toàn bộ mã nguồn (`54` tệp test) | **PASS `404/404` tests (`0` lỗi, 6.70s)** |
| Production Build (`npm run build`) | Next.js 15.3.8 | **PASS (`68/68` trang tĩnh, 19.0s)** |

---

## 4. Kế hoạch Triển khai & Rollback

### Triển khai (Zero-Downtime, Không đổi Database)
1. Merge nhánh `feat/wave2-auth-ai-ux` vào `master` (`--no-ff`) và push lên `origin/master` để Vercel tự động build & deploy lên `https://h2milktea.vercel.app`.
2. Smoke test nhanh sau deploy:
   - Mở `https://h2milktea.vercel.app` trên điện thoại, đăng nhập, đóng tab rồi mở lại xác nhận vẫn giữ phiên.
   - Mở `/order/menu` (QR đặt món) và `/pos`, thử kéo nút bong bóng AI sang góc khác và bấm mở khung chat xác nhận không bị trượt trang nền.

### Rollback (Nếu có bất thường)
- **Không cần thao tác Database.**
- Vào **Vercel Dashboard → Deployments → Promote to Production** bản deployment Đợt 1 (`b6ff6c4` / `b1-pos-rpc-stable`), hoặc `git revert -m 1 <merge-commit>` trên `master`.

---

## 5. Hạng mục Tồn đọng cho Các Đợt Tiếp theo

- **Giao diện Landing Page mới + tách `/login` & `/register`** (tùy chọn cho giai đoạn hoàn thiện Đồ án tốt nghiệp).
- **Dọn cột mật khẩu cũ `DSNV.password`** (đối soát 100% nhân viên sang Supabase Auth trước khi drop cột).
- **Kích hoạt SePay tự động (`SEPAY_API_KEY`)** và **Postgres Rate Limit** khi quán có nhu cầu mở rộng lưu lượng.

# Thiết kế Rate Limit Bền Vững Bằng PostgreSQL (Không Tốn Phí Hạ Tầng)

> **Trạng thái:** **CHỈ LÀ TÀI LIỆU THIẾT KẾ — CHƯA TRIỂN KHAI VÀO CODE.**  
> **Mục tiêu:** Thay thế dần bộ đếm in-memory (`createInMemoryRateLimiter` ở `src/lib/security/apiGuards.ts`) vốn bị reset sau cold start hoặc tách biệt giữa các serverless instance trên Vercel, bằng bộ đếm nguyên tử lưu ngay trên Supabase Postgres sẵn có (chi phí `0₫`).

---

## 1. Vấn đề của Rate Limit In-Memory hiện tại

Hiện tại trên nhánh `hotfix/r06-security`, 6 luồng đang dùng `Map<string, number[]>` trong RAM Node.js:
- `POST /api/auth/change-password`
- `POST /api/auth/forgot-password` (`send_otp`, `verify_otp`, `reset_password`)
- `POST /api/ai/product-creator`
- `POST /api/ai/inventory-helper`
- `POST /api/ai/customer-chat` (nếu áp dụng)
- Đặt món QR (`/api/orders`, `/api/customer-order/*`)

Khi chạy trên Vercel Serverless, nhiều instance chạy song song không chia sẻ RAM. Một client có thể gửi vượt hạn mức qua nhiều instance hoặc sau khi lambda cold start.

---

## 2. Schema Bảng & Chỉ Mục (`public.api_rate_limits`)

Dùng mô hình **Fixed-Window Bucket** theo khóa `(bucket_key, window_start)` để tối ưu chi phí ghi I/O (chỉ 1 lệnh `INSERT ... ON CONFLICT DO UPDATE` mỗi request, không cần mảng timestamp):

```sql
-- Migration dự kiến (chưa áp dụng)
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key    TEXT NOT NULL,
  window_start  TIMESTAMPTZ NOT NULL,
  hit_count     INTEGER NOT NULL DEFAULT 1,
  expires_at    TIMESTAMPTZ NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bucket_key, window_start)
);

-- Index phục vụ dọn dòng hết hạn nhanh, không quét toàn bảng
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expires_at
  ON public.api_rate_limits (expires_at);

-- Bật RLS và không cấp quyền cho anon/authenticated; chỉ service_role / SECURITY DEFINER RPC truy cập
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_rate_limits FROM PUBLIC, anon, authenticated;
```

**Quy ước đặt `bucket_key` & Ngưỡng đề xuất:**

| Luồng API | Mẫu `bucket_key` | Ngưỡng đề xuất | Chính sách khi DB lỗi | Ghi chú Wi-Fi dùng chung tại quán |
|---|---|---|---|---|
| `POST /api/auth/forgot-password` (`send_otp`) | `forgot:send:ip:<ip>`<br>`forgot:send:contact:<method>:<sha256_16>` | `10 req / 900s` (IP)<br>`3 req / 900s` (liên hệ) | **Fail-closed (`503`)** | IP nới lên `10/15p` cho Wi-Fi quán, khóa chặt theo từng `contact` (`3/15p`). |
| `POST /api/auth/forgot-password` (`verify_otp`) | `forgot:verify:ip:<ip>`<br>`forgot:verify:contact:<method>:<sha256_16>` | `15 req / 900s` (IP)<br>`5 lần sai / OTP` | **Fail-closed (`503`)** | Kết hợp `failedAttempts` lưu cùng OTP record trong DB. |
| `POST /api/auth/change-password` | `chgpw:user:<user_id>` | `5 req / 900s` | **Fail-closed (`503`)** | Khóa theo `user_id` đã xác thực, không phụ thuộc IP Wi-Fi quán. |
| `POST /api/ai/product-creator` | `ai:creator:user:<user_id>` | `10 req / 300s` | **Fail-closed / Fallback RAM** | Khóa theo `user_id` (Admin/Quản lý). |
| `POST /api/ai/inventory-helper` | `ai:inv:user:<user_id>` | `10 req / 300s` | **Fail-closed / Fallback RAM** | Khóa theo `user_id` (Thủ kho/Quản lý/Admin). |
| Đặt món QR (`POST /api/orders`, `/api/customer-order/*`) | `qr:order:ip_table:<ip>:<table_id>` *(hoặc `<ip>:<table_id>:<session_id>` nếu có `x-qr-session` / tracking cookie)* | **`6 req / 60s`** hoặc **`20 req / 900s`** mỗi `(IP + bàn/phiên)` | **Fail-open** | **Bắt buộc gắn `table_id`/`session_id`:** nhiều bàn khác nhau và nhân viên dùng chung 1 IP Wi-Fi quán nên không được khóa theo IP đơn lẻ. |
| `POST /api/ai/customer-chat` | `ai:chat:ip_session:<ip>:<table_or_session_id>` *(fallback `anonymous` nếu không truyền bàn/phiên)* | **`10 req / 60s`** và **`40 req / 900s`** mỗi `(IP + bàn/phiên)` | **Fail-open** | Tránh việc 1 khách spam chat làm các bàn khác hoặc nhân viên cùng Wi-Fi bị `429`. |

---

## 3. Hàm Nguyên Tử PL/pgSQL (`public.check_rate_limit`)

Hàm dùng `INSERT ... ON CONFLICT (bucket_key, window_start) DO UPDATE` nên đảm bảo tính nguyên tử (atomic) dưới mức hàng PostgreSQL mà **không cần `SELECT ... FOR UPDATE`** dài dòng và không có race condition check-then-act:

```sql
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket_key      TEXT,
  p_window_seconds  INTEGER,
  p_max_hits        INTEGER
)
RETURNS TABLE (
  allowed           BOOLEAN,
  current_hits      INTEGER,
  remaining         INTEGER,
  retry_after_sec   INTEGER,
  reset_at          TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now           TIMESTAMPTZ := clock_timestamp();
  v_epoch         BIGINT;
  v_win_sec       INTEGER := GREATEST(1, COALESCE(p_window_seconds, 60));
  v_max           INTEGER := GREATEST(1, COALESCE(p_max_hits, 1));
  v_window_start  TIMESTAMPTZ;
  v_expires_at    TIMESTAMPTZ;
  v_hits          INTEGER;
BEGIN
  v_epoch := FLOOR(EXTRACT(EPOCH FROM v_now) / v_win_sec)::BIGINT * v_win_sec;
  v_window_start := TO_TIMESTAMP(v_epoch);
  v_expires_at := v_window_start + make_interval(secs => v_win_sec);

  INSERT INTO public.api_rate_limits (
    bucket_key,
    window_start,
    hit_count,
    expires_at,
    updated_at
  )
  VALUES (
    p_bucket_key,
    v_window_start,
    1,
    v_expires_at,
    v_now
  )
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET
    hit_count  = CASE
                   WHEN public.api_rate_limits.hit_count < v_max
                     THEN public.api_rate_limits.hit_count + 1
                   ELSE public.api_rate_limits.hit_count + 1
                 END,
    updated_at = v_now
  RETURNING public.api_rate_limits.hit_count INTO v_hits;

  -- Dọn ngẫu nhiên ~2% xác suất mỗi request (giới hạn tối đa 200 dòng hết hạn) để không phình bảng
  IF random() < 0.02 THEN
    DELETE FROM public.api_rate_limits
    WHERE ctid IN (
      SELECT ctid
      FROM public.api_rate_limits
      WHERE expires_at < v_now - INTERVAL '5 minutes'
      LIMIT 200
    );
  END IF;

  RETURN QUERY SELECT
    (v_hits <= v_max) AS allowed,
    v_hits AS current_hits,
    GREATEST(0, v_max - v_hits) AS remaining,
    CASE
      WHEN v_hits <= v_max THEN 0
      ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_expires_at - v_now)))::INTEGER)
    END AS retry_after_sec,
    v_expires_at AS reset_at;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;
```

> **Ghi chú:** Kiểm tra tương thích: không cộng vượt mức làm tràn `INTEGER` ở tình huống bình thường; có thể kẹp `LEAST(public.api_rate_limits.hit_count + 1, v_max + 1)` nếu muốn chống tăng số khi bị DDoS kéo dài.

---

## 4. Chiến lược Dọn Dòng Hết Hạn (Cleanup)

1. **Dọn xác suất thấp inline (2% request, `LIMIT 200`):** Chi phí gần bằng `0` trên request thường, tự giữ bảng nhỏ khi chạy ở gói miễn phí không bật `pg_cron`.
2. **Dọn chủ động định kỳ (nếu bật `pg_cron` hoặc Vercel Cron mỗi đêm 03:00):**
   ```sql
   DELETE FROM public.api_rate_limits
   WHERE expires_at < NOW() - INTERVAL '1 hour';
   ```
3. Kích thước thực tế rất nhỏ: giả sử 1.000 request/ngày tạo tối đa vài trăm dòng (~100 KB).

---

## 5. Chính sách Lỗi: Fail-Closed vs Fail-Open

Khi Postgres / Supabase RPC tạm gián đoạn, timeout, hoặc trả lỗi bất ngờ, không áp dụng một chính sách cứng nhắc cho mọi endpoint:

| Nhóm Endpoint | Chính sách khi DB lỗi | Lý do & Hành vi trả về |
|---|---|---|
| `POST /api/auth/change-password`<br>`POST /api/auth/forgot-password` | **FAIL-CLOSED** | Bảo vệ tài khoản, chống brute-force mật khẩu/OTP và **chống spam SMS/Email OTP gây tốn phí** nếu lỗi DB xảy ra trùng lúc bị tấn công. Fallback **tạm chặn (`503 Service Unavailable`)** (hoặc bắt buộc siết chặt hơn nếu có circuit-breaker cục bộ trong cùng instance) với thông báo: `"Hệ thống xác thực tạm bận, vui lòng thử lại sau ít giây."` |
| `POST /api/ai/product-creator`<br>`POST /api/ai/inventory-helper` | **FAIL-CLOSED (hoặc Fallback in-memory nghiêm ngặt)** | Đều đã yêu cầu đăng nhập + RBAC, lại gọi Gemini API tốn quota/chi phí -> nếu RPC Postgres lỗi, fallback sang in-memory limiter cùng ngưỡng; chỉ trả `503` nếu không kiểm tra được. |
| Đặt món QR (`/api/orders`, `/api/customer-order/*`)<br>`POST /api/ai/customer-chat` | **FAIL-OPEN** | **Ưu tiên doanh thu & trải nghiệm khách tại bàn**: không bao giờ chặn khách gọi món chỉ vì bảng rate-limit tạm chậm/lỗi. Khi RPC lỗi: `console.warn('[RateLimit] fail-open ...')`, fallback sang kiểm tra nhẹ in-memory (để vẫn chặn vòng lặp vô tận trên 1 instance) và **cho request đi tiếp**. |

Pseudo-code helper chung dự kiến (`checkDistributedRateLimit`):

```ts
export async function checkDistributedRateLimit(params: {
  supabaseAdmin: ReturnType<typeof createAdminSupabaseClient>;
  bucketKey: string;
  windowSeconds: number;
  maxHits: number;
  failurePolicy: 'fail-closed' | 'fail-open';
  fallbackLimiter?: { check: (k: string) => RateLimitResult };
}): Promise<{ allowed: boolean; statusCode?: 429 | 503; retryAfterSec: number; source: 'postgres' | 'fallback' }> {
  // 1. Gọi supabaseAdmin.rpc('check_rate_limit', ...) kèm timeout ngắn ~1200ms
  // 2. Nếu có kết quả hợp lệ -> trả về allowed + retryAfterSec
  // 3. Nếu lỗi kết nối / timeout:
  //    - failurePolicy === 'fail-closed' -> { allowed: false, statusCode: 503, retryAfterSec: 30, source: 'fallback' }
  //    - failurePolicy === 'fail-open' -> log console.warn, dùng fallbackLimiter nếu có hoặc cho phép đi qua { allowed: true, ... }
}
```

---

## 6. Kế hoạch Kiểm thử Đồng thời (Concurrency Test Plan)

Thực hiện trên **STAGING** sau khi áp dụng migration:
1. Dùng Node script chạy `Promise.all(...)` bắn **10 request đồng thời** cho cùng một `bucket_key` với ngưỡng `p_max_hits = 3`, `p_window_seconds = 60`:
   - Kỳ vọng: đúng **3 request** nhận `allowed = true` (`current_hits = 1, 2, 3`), **7 request** còn lại nhận `allowed = false` (`429` + `Retry-After > 0`).
2. Kiểm tra sang cửa sổ kế tiếp (`window_start` mới): `hit_count` reset về `1` (`allowed = true`).
3. Mô phỏng lỗi DB (mock RPC error/timeout):
   - `forgot-password` / `change-password` trả `503` (**fail-closed**).
   - Đặt món QR / `customer-chat` vẫn cho request hợp lệ đi qua (**fail-open**) và có log cảnh báo.
4. Kiểm tra độ trễ: đo p95 thời gian gọi RPC `check_rate_limit` trên STAGING (kỳ vọng < 30–60ms mỗi lần).

---

## 7. Ước lượng Công sức Triển khai (Khi được duyệt)

| Hạng mục | Thời gian ước tính |
|---|---|
| Viết SQL migration + rollback (`api_rate_limits` + `check_rate_limit`) & thử trên STAGING | 1 giờ |
| Viết helper `checkDistributedRateLimit` (timeout + `fail-closed`/`fail-open` + unit test) | 1.5 giờ |
| Tích hợp vào 5–6 route (`forgot-password`, `change-password`, `product-creator`, `inventory-helper`, `customer-chat`, QR order) | 1.5 giờ |
| Viết & chạy script test đồng thời + hồi quy `vitest` + `build` | 1 giờ |
| **Tổng cộng** | **~5 giờ (khoảng 0.5–1 ngày công)** |

# Đánh giá Diff Toàn Nhánh `hotfix/r06-security` (So với `master`)

> **Mục tiêu:** Rà soát 100% các tệp đã thêm mới hoặc chỉnh sửa trên nhánh `hotfix/r06-security` trước khi merge vào `master`, phục vụ audit bảo mật B0 (R-06), đánh giá rủi ro hồi quy và chuẩn bị phương án rollback.  
> **Lưu ý giao cắt nhánh B1 (`feature/b1-pos-rpc`):** `0` tệp trùng lặp (đã kiểm chứng bằng `git diff --name-only`).

---

## 1. Bảo mật API Server & Guard dùng chung

| File | Loại | Lý do thay đổi | Rủi ro hồi quy | Cách rollback |
|---|---|---|---|---|
| `src/lib/security/rolePermissions.ts` | Thêm mới | Bảng quyền duy nhất (`ROLE_PERMISSION_MATRIX`) dùng chung cho cả `apiGuards.ts` (server) và `clientRoleUtils.ts` (UI), chuẩn hóa vai trò qua `resolveCanonicalRole` (gồm `'pha chế / bếp'`) và log cảnh báo một lần (`warnedUnknownRoles`) + fallback an toàn về `'staff'` khi gặp giá trị lạ. | Rất thấp (pure module, được test phủ 100% ma trận hành động × vai trò). | Xóa file & revert `30ce1d3`, `153df2c`, `67a4477`. |
| `src/lib/security/apiGuards.ts` | Thêm mới / Refactor | Tập trung helper RBAC ủy quyền về `rolePermissions.ts` (`isAdminRole`, `isManagerOrAdminRole`, `isInventoryAllowedRole`, `canRolePerform`), `createInMemoryRateLimiter`, `resetRateLimiter`, `extractClientIp`. | Rất thấp. | Xóa file hoặc `git revert` commit B0 tương ứng. |
| `src/app/api/auth/create-user/route.ts` | Sửa | Bắt buộc session hợp lệ + chỉ `Admin` được tạo tài khoản (`401`/`403`). | `Quản lý` từng tạo nhân viên qua API này sẽ nhận `403` (đã ẩn nút trên UI cho đúng nghiệp vụ). | Revert file về `master` (`c2655ce`). |
| `src/app/api/db/route.ts` | Sửa | Bắt buộc đăng nhập cho cả `GET`/`POST`, phân quyền ghi theo từng bảng (`DSNV`, `DMHH`, `CAUHINH`, `NGUYENLIEU`/`NHAPXUATKHO`/`KIEMKEKHO`/`NHACUNGCAP`), chặn vai trò thấp hủy hóa đơn (`'Trạng thái': 'Đã hủy'`), giới hạn `GET DSNV` cho vai trò thấp (chỉ dòng của mình) và bổ sung `?fields=minimal` chỉ trả `{ id, 'Họ và Tên', 'Chức vụ' }`. | Thấp-Trung bình: màn hình nào đọc `DSNV` mà chưa gọi `fields=minimal` với vai trò thấp chỉ thấy 1 dòng của bản thân; caller chưa có cookie sẽ nhận `401`. | Revert file hoặc bỏ chặn/fields=minimal ở `GET`/`POST /api/db`. |
| `src/app/api/print/dispatch/route.ts` | Sửa | Bắt buộc đăng nhập cho `GET`/`PUT`/`POST`; chỉ `Quản lý`/`Admin` được `PUT` cấu hình máy in Cloud. | Thiết bị chưa đăng nhập (trạm in chạy độc lập không cookie) không claim được lệnh in; vai trò thấp không đồng bộ cấu hình lên Cloud (`403`). | Revert file về `master`. |
| `src/app/api/auth/change-password/route.ts` | Sửa | Bắt buộc session hợp lệ (`401`), kiểm tra chính chủ hoặc `Admin` (`403`), rate limit (`429`). | Thấp: người dùng chưa đăng nhập hoặc đổi hộ mật khẩu người khác sẽ bị chặn. | Revert file về `master`. |
| `src/pages/api/payment/sepay-webhook.ts` | Sửa | Cơ chế **fail-closed** (`503`) nếu thiếu `SEPAY_API_KEY`; so sánh token an toàn bằng `timingSafeEqual` kèm kiểm tra độ dài tránh `RangeError`; chỉ lọc hóa đơn chưa thanh toán. | **Cao nếu thiếu env:** Production **bắt buộc** phải có `SEPAY_API_KEY` trước khi deploy, nếu thiếu webhook SePay trả `503`. | Đặt `SEPAY_API_KEY` trên Vercel hoặc revert file. |
| `src/pages/api/kitchen/clear-stale.ts` | Sửa | Bắt buộc đăng nhập (`401`) và chỉ cho phép `Pha chế/Bếp`, `Quản lý`, `Admin` (`403`). | `Thu ngân`/`Thủ kho` bấm dọn bếp sẽ bị chặn (đã ẩn nút ở UI). | Revert file về `master`. |
| `src/app/api/image-proxy/route.ts` | Sửa | Chống SSRF: chỉ allowlist các host ảnh thực tế dùng trong `DMHH` (`images.unsplash.com`, `res.cloudinary.com`, `th.bing.com`, `bepos.io`), chặn IP nội bộ/private, giới hạn `Content-Type` ảnh & dung lượng tối đa. | Nếu thêm món mới dùng URL ảnh từ host lạ chưa nằm trong `ALLOWED_HOSTS`, proxy sẽ chặn (`403`). | Bổ sung domain hợp lệ vào `ALLOWED_HOSTS` hoặc revert file. |
| `src/app/api/ai/product-creator/route.ts` | Sửa | Bắt buộc đăng nhập + chỉ `Quản lý`/`Admin` (`403`) + rate limit (`429`). | Vai trò khác không gọi được AI tạo món. | Revert file về `master`. |
| `src/app/api/ai/inventory-helper/route.ts` | Sửa | Bắt buộc đăng nhập + `Thủ kho`/`Quản lý`/`Admin` (`403`) + rate limit (`429`). | `Thu ngân`/`Pha chế` không gọi được AI nhập kho nhanh. | Revert file về `master`. |

---

## 2. Đồng bộ UI theo Vai trò & Chế độ `DSNV?fields=minimal`

| File | Loại | Lý do thay đổi | Rủi ro hồi quy | Cách rollback |
|---|---|---|---|---|
| `src/lib/security/clientRoleUtils.ts` | Thêm mới | Helper client `getClientRoleFlags(userData)` đồng bộ 5 vai trò với API B0. | Rất thấp (pure helper). | Xóa file. |
| `src/utils/authUtils.ts` | Sửa | Thêm `getStaffDirectory()` gọi `/api/db?table=DSNV&fields=minimal` (chỉ `{ id, 'Họ và Tên', 'Chức vụ' }`). | Rất thấp: chỉ bổ sung hàm mới, không đổi các hàm cũ. | Revert hunk trong `authUtils.ts`. |
| `src/app/(dashboard)/reports/staff/page.tsx` | Sửa | Dùng `AuthUtils.getStaffDirectory()` thay `getAllNhanVien()` để vai trò thấp vẫn xem báo cáo tên nhân viên mà không cần `DSNV` đầy đủ. | Thấp: báo cáo nhân sự vẫn gom theo `Họ và Tên`. | Revert file. |
| `src/app/(dashboard)/reports/comprehensive/page.tsx` | Sửa | Dùng `AuthUtils.getStaffDirectory()` khi tải `employees` cho tab Nhân Sự. | Thấp: nếu hóa đơn lưu `username` khác `Họ và Tên`, `empMap` không có `username` để ánh xạ; hầu hết hóa đơn POS hiện lưu `Họ và Tên`. | Revert file. |
| `src/app/(dashboard)/nhanvien/page.tsx` & `components/DataTableToolbar.tsx` | Sửa | Ẩn nút `"Thêm nhân viên"` (header + toolbar desktop/mobile) với non-Admin (`QL-04`); hiện banner tiếng Việt cho vai trò thấp chỉ xem hồ sơ cá nhân. | `Quản lý` không còn tạo mới nhân viên được (đúng theo B0 `/api/auth/create-user` chỉ Admin). | Revert 2 file. |
| `src/app/(dashboard)/kitchen/components/KitchenDisplay.tsx` | Sửa | Ẩn nút `"Làm sạch bếp"` với vai trò không thuộc Bếp/Quản lý/Admin; không xóa `localStorage` nếu `clear-stale` trả `403`. | Rất thấp: cải thiện an toàn khi `403`. | Revert file. |
| `src/app/(dashboard)/pos/components/kitchen/KitchenDisplay.tsx` | Sửa | Tương tự cho màn hình KDS gắn trong POS. | Rất thấp. | Revert file. |
| `src/app/(dashboard)/settings/features/page.tsx` | Sửa | Kiểm tra `401`/`403` khi gọi `/api/kitchen/clear-stale` và báo toast tiếng Việt. | Rất thấp. | Revert file. |
| `src/components/PrintBridgeSettingsCard.tsx` | Sửa | Hiển thị thông báo tiếng Việt rõ ràng khi `PUT /api/print/dispatch` trả `403` thay vì câu chung chung. | Rất thấp. | Revert file. |
| `src/app/(dashboard)/menu/products/page.tsx` | Sửa | Ẩn nút `"Thêm bằng AI ✨"` và `"Thêm sản phẩm"` với vai trò thấp hơn `Quản lý`. | Thấp: giữ nguyên `<Dialog>` mount để tránh lỗi JSX. | Revert file. |
| `src/app/(dashboard)/menu/nguyenlieu/page.tsx` | Sửa | Mở quyền `canManageInventory` cho `Thủ kho` (trước đây quên `Thủ kho`) và ẩn nút AI/Thêm/Sửa với `Thu ngân`/`Pha chế`. | Rất thấp. | Revert file. |
| `src/app/(dashboard)/menu/nguyenlieu/components/AIInventoryQuickModal.tsx` | Sửa | Kiểm tra `result.success === false` khi tạo nguyên liệu hoặc phiếu kho qua `authUtils`, tránh báo thành công giả khi `403`. | Rất thấp. | Revert file. |
| `src/app/(dashboard)/inventory/transactions/page.tsx` & `hooks/useInventoryTransactions.ts` | Sửa | Cho phép `Thủ kho` thao tác UI kho, ẩn nút với `Thu ngân`/`Pha chế`, ném lỗi `result.message` khi `403`. | Rất thấp. | Revert 2 file. |
| `src/app/(dashboard)/inventory/stocktake/page.tsx` & `hooks/useStocktake.ts` | Sửa | Tương tự cho Kiểm kê kho (`KIEMKEKHO`). | Rất thấp. | Revert 2 file. |
| `src/app/(dashboard)/inventory/suppliers/page.tsx` & `hooks/useSuppliers.ts` | Sửa | Tương tự cho Nhà cung cấp (`NHACUNGCAP`), bỏ `.catch(() => null)` nuốt lỗi. | Rất thấp. | Revert 2 file. |
| `src/app/(dashboard)/products/hooks/useProducts.ts` | Sửa | Kiểm tra `result.success === false` trong hook `useProducts` (thêm/sửa/copy/xóa `DMHH`) để không báo thành công giả khi `403`. | Rất thấp. | Revert file. |

---

## 3. Vá Quên Mật Khẩu (`forgot-password`)

| File | Loại | Lý do thay đổi | Rủi ro hồi quy | Cách rollback |
|---|---|---|---|---|
| `src/app/api/auth/forgot-password/route.ts` | Sửa | Chống dò tài khoản (`200` đồng nhất ở `send_otp`, bỏ `username`/`fullName`/`destinationMasked`), **gỡ `admin.auth.admin.createUser` & đặt `shouldCreateUser: false`** để yêu cầu ẩn danh không thể tạo user Auth, `crypto.randomInt`, rate limit IP & liên hệ (`429`), khóa 5 lần nhập sai OTP (`429`), đồng bộ DB `app_settings` giữa các instance serverless. | Cần UI mới ở `login.tsx` gửi kèm `contact` + `method`; nếu nhân viên chưa có trong `auth.users`, quản trị viên cần tạo/đồng bộ trước thay vì để endpoint ẩn danh tự tạo. | Revert cùng lúc 3 file `forgot-password/route.ts`, `login.tsx`, `passwordSync.ts`. |
| `src/app/login.tsx` | Sửa | Gửi `contact` + `method` ở bước `verify_otp` & `reset_password`; chỉ nhận `resolvedUsername` sau khi OTP được xác thực đúng; bổ sung gợi ý kiểm tra lại thông tin / liên hệ Quản lý khi chưa nhận được OTP. | Thấp: phụ thuộc đồng bộ với `forgot-password/route.ts`. | Revert cùng `forgot-password/route.ts`. |
| `src/lib/supabase/passwordSync.ts` | Sửa | Thêm trường `failedAttempts?: number` vào `OtpRecord`. | Không có (additive type field). | Revert cùng `forgot-password/route.ts`. |

---

## 4. Test & Smoke E2E STAGING

| File | Loại | Lý do thay đổi | Rủi ro hồi quy | Cách rollback |
|---|---|---|---|---|
| `tests/unit/b0-security-hotfix.test.ts` | Thêm mới | Kiểm thử `401`/`403`/`429`, SSRF `image-proxy`, fail-closed `sepay-webhook` (kể cả độ dài khác nhau trước `timingSafeEqual`), catalog QR ẩn danh. | Không (chỉ chạy trong Vitest). | Xóa file. |
| `tests/unit/b0-permission-matrix.test.ts` | Thêm mới | Kiểm thử ma trận API trực tiếp theo từng vai trò × bảng/thao tác. | Không. | Xóa file. |
| `tests/unit/b0-ui-roles-and-directory.test.ts` | Thêm mới | Kiểm thử `getClientRoleFlags()` cho 5 vai trò và `DSNV?fields=minimal` chỉ trả `id`, `Họ và Tên`, `Chức vụ`. | Không. | Xóa file. |
| `tests/unit/auth-and-session.test.ts`, `kitchen-cleanup.test.ts`, `sepay-webhook.test.ts`, `forgot-and-change-password.test.ts` | Sửa | Cập nhật mock auth/RBAC B0; bổ sung test chống dò tài khoản, rate limit `429`, khóa 5 lần sai OTP và đồng bộ đa-instance `app_settings`. | Không (chỉ ảnh hưởng unit test). | Revert các file test. |
| `tests/unit/staging-scripts-guard.test.ts` | Thêm mới | Xác nhận các script STAGING (`run-manual-role-checklist.mjs`, `staging-e2e-smoke.mjs`, `run-e2e-test.mjs`) đều gọi `check-env.mjs`, không chứa mật khẩu cứng và chặn cứng production. | Không (chỉ chạy trong Vitest). | Xóa file. |
| `scripts/run-e2e-test.mjs` | Sửa | Chặn cứng nếu trỏ vào production (`h2milktea.vercel.app`), bắt buộc `check-env.mjs`, đọc `E2E_BASE_URL` & tự dò Chrome/Edge. | Không chạy nhầm production nữa. | Revert file. |
| `tests/e2e/h2milktea-e2e.spec.ts` | Sửa | Ghi chú rõ file chỉ là metadata `PLAYWRIGHT_E2E_SPECS`, chưa cài `@playwright/test`. | Không (chỉ sửa comment). | Revert file. |
| `scripts/staging-e2e-smoke.mjs` | Thêm mới | Smoke test `playwright-core` headless chạy thật trên STAGING (QR ẩn danh, `401` guards, login & forgot-password). | Không (script chạy tay/CI STAGING). | Xóa file. |
| `scripts/run-manual-role-checklist.mjs` | Thêm mới | Script kiểm thử trình duyệt thật 29 ca phân quyền 6 vai trò + 4 luồng nghiệp vụ thật trên STAGING (sinh mật khẩu test ngẫu nhiên hoặc qua `STAGING_TEST_PASSWORD`). | Không (script chạy tay trên STAGING, tự chặn production và dọn dữ liệu test). | Xóa file. |

---

## 5. Tài liệu B0 (`docs/stable/*`)

| File | Loại | Lý do thay đổi | Rủi ro hồi quy | Cách rollback |
|---|---|---|---|---|
| `docs/stable/hotfix-deploy-checklist.md` | Thêm mới | Checklist deploy nhanh & rollback cơ bản, host ảnh `DMHH`, biến môi trường. | Không. | Xóa file. |
| `docs/stable/b0-permission-matrix.md` | Thêm mới | Ma trận quyền Trước/Sau B0, danh sách biến môi trường Production, kế hoạch merge/rebase. | Không. | Xóa file. |
| `docs/stable/hotfix-merge-and-rollback.md` | Thêm mới | Quy trình merge `--no-ff`, tag `hotfix-r06`, smoke check theo vai trò, lệnh `git revert -m 1`. | Không. | Xóa file. |
| `docs/stable/postgres-rate-limit-design.md` | Thêm mới | Thiết kế chi tiết Rate Limit Postgres (schema, hàm PL/pgSQL, khóa `(IP + table_id/session_id)` cho QR/chat tránh nghẽn Wi-Fi quán, cleanup, fail-closed/fail-open) — **chưa triển khai**. | Không. | Xóa file. |
| `docs/stable/known-limitations.md` | Thêm mới | Giải đáp `[V9] DSNV.password` (nơi lưu thật, plaintext legacy, toàn bộ điểm đọc/ghi, hướng gỡ ở đợt có migration), kèm ghi nhận R-01/B1 và giới hạn `user_metadata.session_history`. | Không. | Xóa file. |
| `docs/stable/b0-diff-review.md` | Thêm mới | Tài liệu này (rải file, lý do, rủi ro, rollback toàn nhánh hotfix). | Không. | Xóa file. |
| `docs/stable/manual-role-test-checklist.md` | Thêm mới | Hướng dẫn tạo 5 tài khoản STAGING & kết quả kiểm thử thật 6 vai trò + 4 luồng nghiệp vụ. | Không. | Xóa file. |
| `docs/stable/pr-hotfix-r06.md` | Thêm mới | Nội dung Pull Request chính thức `hotfix/r06-security` → `master`, checklist deploy & rollback. | Không. | Xóa file. |

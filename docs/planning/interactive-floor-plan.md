# Kế hoạch Triển khai: Sơ đồ Mặt bằng Tương tác (Interactive Floor Plan)

> **Nhánh triển khai:** `exp/thesis-perfect` (tuyệt đối không chạy migration/test lên DB Production của `master`).  
> **Mục tiêu:** Bổ sung chế độ xem & tương tác **Sơ đồ mặt bằng** (kiểu phòng chiếu rạp / bản đồ game) cho cả **Quản lý bàn (`/tables`)** (kéo thả thiết kế) và **POS Chọn bàn (`TableModal`)** (thu ngân nhìn trực quan vị trí, trạng thái trống/có khách, bấm chọn bàn tức thì).

---

## 1. Yêu cầu đã chốt với Chủ dự án

1. **Cơ chế xếp bàn — Hybrid Snap**:
   - Kéo thả tự do bằng chuột & cảm ứng (Pointer Events).
   - **Magnetic Guides**: khi kéo bàn lại gần cạnh/tâm bàn khác (trong ngưỡng `8px`), tự hít thẳng hàng hoặc sát cạnh kèm đường gióng (alignment guide line).
   - **Snap-to-Grid (bật/tắt được)**: hít lưới `20px` để căn thẳng hàng gọn gàng.
2. **Mốc không gian quán (Fixtures)**:
   - Hỗ trợ 6 mốc cơ bản có thể kéo thả, đổi kích thước/xoay trên từng khu vực:
     - `counter` — Quầy pha chế / Thu ngân
     - `door` — Cửa ra vào
     - `stairs` — Cầu thang
     - `wc` — Nhà vệ sinh (WC)
     - `wall` — Tường / Vách ngăn
     - `plant` — Cây xanh / Trang trí
3. **Hình dáng bàn (Table Shapes)**:
   - 4 dáng cơ bản: `square` (Vuông), `circle` (Tròn), `rect` (Chữ nhật / Sofa dài), `bar` (Quầy bar).
   - Tự gợi ý kích thước mặc định & hiển thị chấm/thanh ghế mô phỏng quanh bàn theo `Sức chứa tối đa` (`2`, `4`, `6`, `8+`).
4. **Lưu trữ & Đồng bộ**:
   - Lưu lên **Supabase** theo từng Khu vực (`Tầng 1`, `Tầng 2`, `Ngoài trời`, `Quầy bar`, `Phòng VIP`…) để xếp 1 lần đồng bộ mọi máy POS và điện thoại.
   - Cache phía client bằng `localStorage` (*stale-while-revalidate*) để mở `TableModal` trên POS tức thì.

---

## 2. Hợp đồng Dữ liệu Dùng chung (Shared Contract)

### 2.1. Hệ tọa độ Canvas ảo
- Kích thước canvas chuẩn: **`1200 × 750`** (tỷ lệ `16:10`), `gridSize = 20`.
- Tọa độ `x, y, w, h` của bàn và mốc đều tính theo đơn vị canvas chuẩn (`0..1200`, `0..750`).
- Khi hiển thị trên các màn hình khác nhau, khung bản đồ co giãn theo tỷ lệ thực tế (`scale`), đảm bảo vị trí tương đối giữa các bàn và mốc luôn khớp 100%.

### 2.2. Database Schema (Supabase — môi trường thử nghiệm `exp/thesis-perfect`)

**1) Mở rộng bảng `DSBAN` (nullable, tương thích ngược 100%):**
```sql
ALTER TABLE "DSBAN"
  ADD COLUMN IF NOT EXISTS pos_x numeric,
  ADD COLUMN IF NOT EXISTS pos_y numeric,
  ADD COLUMN IF NOT EXISTS width numeric,
  ADD COLUMN IF NOT EXISTS height numeric,
  ADD COLUMN IF NOT EXISTS shape text,
  ADD COLUMN IF NOT EXISTS rotation integer DEFAULT 0;
```

**2) Bảng mới `floor_plan_layouts`:**
```sql
CREATE TABLE IF NOT EXISTS public.floor_plan_layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_name text NOT NULL UNIQUE,
  canvas_width integer NOT NULL DEFAULT 1200,
  canvas_height integer NOT NULL DEFAULT 750,
  grid_size integer NOT NULL DEFAULT 20,
  fixtures jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);
```

**3) RLS Policies:**
- `SELECT`: cho phép nhân viên đã đăng nhập (`authenticated`) hoặc truy vấn qua admin client đã kiểm tra `getAuthenticatedStaff`.
- `INSERT / UPDATE / DELETE`: chỉ `Admin` hoặc `Quản lý`.

### 2.3. TypeScript Types (`src/components/floor-plan/types.ts`)
```ts
export type TableShape = 'square' | 'circle' | 'rect' | 'bar';

export type FixtureType = 'counter' | 'door' | 'stairs' | 'wc' | 'wall' | 'plant';

export interface FloorPlanFixture {
  id: string;
  type: FixtureType;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface FloorPlanAreaLayout {
  area_name: string;
  canvas_width: number;
  canvas_height: number;
  grid_size: number;
  fixtures: FloorPlanFixture[];
  updated_at?: string;
}

export interface TablePositionPatch {
  IDBAN: string;
  pos_x: number | null;
  pos_y: number | null;
  width?: number | null;
  height?: number | null;
  shape?: TableShape | null;
  rotation?: 0 | 90 | 180 | 270;
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
}
```

### 2.4. API Contract (`/api/tables/floor-plan`)

- **`GET /api/tables/floor-plan`** (optional query `?area=Tầng%201`):
  - Kiểm tra đăng nhập bằng `getAuthenticatedStaff`.
  - Response `200`:
    ```json
    {
      "success": true,
      "layouts": [
        {
          "area_name": "Tầng 1",
          "canvas_width": 1200,
          "canvas_height": 750,
          "grid_size": 20,
          "fixtures": [],
          "updated_at": "2026-12-21T04:00:00.000Z"
        }
      ]
    }
    ```
- **`PUT /api/tables/floor-plan`**:
  - Kiểm tra quyền `Admin` hoặc `Quản lý` (nếu không đủ quyền trả `403`).
  - Body:
    ```json
    {
      "area_name": "Tầng 1",
      "canvas_width": 1200,
      "canvas_height": 750,
      "grid_size": 20,
      "fixtures": [],
      "tables": [
        { "IDBAN": "B001", "pos_x": 120, "pos_y": 80, "width": 100, "height": 100, "shape": "square", "rotation": 0 }
      ]
    }
    ```
  - Validate tọa độ nằm trong biên `[0..canvas_width]`, `[0..canvas_height]`, `fixtures` là mảng hợp lệ (tối đa 50 mốc/khu vực).
  - Upsert `floor_plan_layouts` theo `area_name` + cập nhật hàng loạt vị trí/hình dáng trong `DSBAN`.
  - Response `200`: `{ "success": true, "layout": { ... }, "updatedTablesCount": 8 }`.

---

## 3. Quy hoạch File & Phạm vi Từng Agent (Tránh Conflict)

| Agent | File sở hữu / được sửa | Không tự ý sửa |
| :--- | :--- | :--- |
| **DB / BE** | `supabase/migrations/*_floor_plan.sql`, `src/app/api/tables/floor-plan/route.ts`, `src/app/(dashboard)/tables/types/table.ts` (thêm field optional) | UI components |
| **DESIGN** | `src/components/floor-plan/{types.ts,constants.ts,FloorPlanCanvas.tsx,FloorPlanTableNode.tsx,FloorPlanFixtureNode.tsx,FloorPlanLegend.tsx,FloorPlanEditorToolbar.tsx}` | API routes, migration |
| **FE / POS** | `src/lib/pos/floorPlanSnap.ts`, `src/app/(dashboard)/tables/page.tsx`, `src/app/(dashboard)/tables/hooks/useTables.ts`, `src/app/(dashboard)/pos/components/TableModal.tsx`, `src/utils/authUtils.ts` (dọn cache khi logout) | Migration SQL |
| **QA / TEST** | `tests/unit/floor-plan.test.ts` (bổ sung suite nếu cần theo quy ước `MASTER_AUTO_TEST_SUITES`), báo cáo kiểm thử | Không sửa code nghiệp vụ nếu chưa bàn giao bug report |

---

## 4. Quy chuẩn UI/UX & Hiệu năng (Bắt buộc)

- **Thư viện UI**: Toast chỉ dùng `sonner`, không thêm thư viện canvas nặng (dùng HTML/SVG + `transform: translate3d(...)`, chỉ `transition-colors`/`transition-opacity`, không `transition-all`).
- **Trạng thái bàn rõ ràng cả Light & Dark mode** (màu + biểu tượng + viền, không chỉ dựa vào màu):
  - Trống: xanh ngọc nhạt + chấm xanh.
  - Đang có khách: vàng/hổ phách nổi bật + badge số món + tạm tính `tabular-nums` (ẩn số tiền nếu `!canViewRevenue`).
  - Đang chọn / Nhân viên khác đang mở: viền `ring-2` xanh đậm + nhãn tên nhân viên.
  - Bảo trì: xám mờ + icon khóa (không cho bấm chọn bán).
- **Fallback bàn chưa có tọa độ**:
  - Trong `/tables` (Editor): gom vào khay **"Bàn chưa xếp lên sơ đồ"** để kéo vào hoặc bấm **"Tự xếp nhanh"**.
  - Trong `TableModal` (POS): tự xếp gọn theo lưới ở phần trống phía dưới nếu chưa có `pos_x/pos_y`.
- **Responsive & Accessibility**:
  - Có nút Zoom (`-` / `100%` / `+` / `Vừa khung`), hỗ trợ chạm trên tablet/mobile, trên màn hẹp có nút chuyển nhanh sang `Lưới`.
  - Chọn bàn bằng bàn phím (`Tab` / `Enter`), `aria-label` rõ ràng cho mọi nút icon và từng bàn.

---

## 5. Thứ tự Triển khai & Definition of Done (DoD)

1. **Giai đoạn 1 (Song song):** `DB/BE` + `DESIGN` làm đồng thời dựa trên Mục 2.
2. **Giai đoạn 2:** `FE/POS` viết `floorPlanSnap.ts`, ghép bộ UI của `DESIGN` với API của `DB/BE` vào `/tables` và `TableModal.tsx`.
3. **Giai đoạn 3:** `QA/TEST` viết & chạy unit test, test thực tế desktop `1280×800` + mobile `390×844` (Light & Dark mode); `DESIGN` review hoàn thiện.

**Điều kiện nghiệm thu:**
- Kéo thả bàn (tự do + tự hít thẳng hàng + bật/tắt hít lưới) và thêm/xóa/xoay mốc Quầy/Cửa/Cầu thang/WC/Tường/Cây lưu lên Supabase thành công, F5 giữ nguyên 100%.
- POS `TableModal` mở nhanh, hiển thị đúng vị trí + trạng thái realtime của bàn, click chọn bàn mượt không lag.
- `npm test`, `npm run lint`, `npm run verify` và `npm run build` đều pass sạch.
- Không commit/push các file ngoài phạm vi (`.agents/`, `GEMINI.md`).

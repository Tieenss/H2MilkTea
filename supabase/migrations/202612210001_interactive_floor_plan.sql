-- ============================================================================
-- Migration: 202612210001_interactive_floor_plan.sql
-- Mục tiêu:
--   1. Mở rộng bảng DSBAN thêm 6 cột tọa độ/hình dáng nullable (tương thích ngược 100%)
--   2. Tạo bảng floor_plan_layouts lưu mốc không gian (fixtures) theo khu vực
--   3. Thiết lập RLS policies (Staff hoạt động được SELECT; chỉ Admin/Quản lý được ghi)
--   4. Tạo RPC save_floor_plan_layout(jsonb) lưu nguyên tử layout + batch update DSBAN
-- Target: Supabase DB Thử nghiệm / Đồ án (exp/thesis-perfect — Ref: qhvgvoisewsssoouuinq)
-- Rollback: supabase/rollbacks/202612210001_interactive_floor_plan.down.sql
-- ============================================================================

BEGIN;

-- 1. Mở rộng bảng DSBAN (nullable, tương thích ngược 100%)
ALTER TABLE public."DSBAN"
  ADD COLUMN IF NOT EXISTS pos_x numeric,
  ADD COLUMN IF NOT EXISTS pos_y numeric,
  ADD COLUMN IF NOT EXISTS width numeric,
  ADD COLUMN IF NOT EXISTS height numeric,
  ADD COLUMN IF NOT EXISTS shape text,
  ADD COLUMN IF NOT EXISTS rotation integer DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_dsban_shape') THEN
    ALTER TABLE public."DSBAN"
      ADD CONSTRAINT chk_dsban_shape
      CHECK (shape IS NULL OR shape IN ('square', 'circle', 'rect', 'bar'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_dsban_rotation') THEN
    ALTER TABLE public."DSBAN"
      ADD CONSTRAINT chk_dsban_rotation
      CHECK (rotation IS NULL OR rotation IN (0, 90, 180, 270));
  END IF;
END $$;

-- 2. Tạo bảng floor_plan_layouts
CREATE TABLE IF NOT EXISTS public.floor_plan_layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_name text NOT NULL UNIQUE,
  canvas_width integer NOT NULL DEFAULT 1200 CHECK (canvas_width BETWEEN 400 AND 4000),
  canvas_height integer NOT NULL DEFAULT 750 CHECK (canvas_height BETWEEN 300 AND 3000),
  grid_size integer NOT NULL DEFAULT 20 CHECK (grid_size BETWEEN 5 AND 100),
  fixtures jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fixtures) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

-- 3. RLS Policies cho floor_plan_layouts
ALTER TABLE public.floor_plan_layouts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.floor_plan_layouts FROM public, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.floor_plan_layouts TO authenticated;
GRANT ALL ON TABLE public.floor_plan_layouts TO service_role;

DROP POLICY IF EXISTS "staff read floor_plan_layouts" ON public.floor_plan_layouts;
CREATE POLICY "staff read floor_plan_layouts"
  ON public.floor_plan_layouts
  FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "admin_manager manage floor_plan_layouts" ON public.floor_plan_layouts;
CREATE POLICY "admin_manager manage floor_plan_layouts"
  ON public.floor_plan_layouts
  FOR ALL
  TO authenticated
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- 4. RPC lưu nguyên tử (Single-Transaction ACID): upsert floor_plan_layouts + batch update DSBAN
CREATE OR REPLACE FUNCTION public.save_floor_plan_layout(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_area_name text;
  v_canvas_width integer;
  v_canvas_height integer;
  v_grid_size integer;
  v_fixtures jsonb;
  v_tables jsonb;
  v_updated_by text;
  v_layout_row public.floor_plan_layouts%ROWTYPE;
  v_table_item jsonb;
  v_idban text;
  v_row_count integer;
  v_updated_count integer := 0;
BEGIN
  v_area_name := nullif(trim(coalesce(payload->>'area_name', '')), '');
  IF v_area_name IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Thiếu tên khu vực (area_name).');
  END IF;

  v_canvas_width := coalesce((payload->>'canvas_width')::integer, 1200);
  v_canvas_height := coalesce((payload->>'canvas_height')::integer, 750);
  v_grid_size := coalesce((payload->>'grid_size')::integer, 20);
  v_fixtures := coalesce(payload->'fixtures', '[]'::jsonb);
  v_tables := coalesce(payload->'tables', '[]'::jsonb);
  v_updated_by := nullif(trim(coalesce(payload->>'updated_by', '')), '');

  INSERT INTO public.floor_plan_layouts (
    area_name,
    canvas_width,
    canvas_height,
    grid_size,
    fixtures,
    updated_at,
    updated_by
  ) VALUES (
    v_area_name,
    v_canvas_width,
    v_canvas_height,
    v_grid_size,
    v_fixtures,
    now(),
    v_updated_by
  )
  ON CONFLICT (area_name) DO UPDATE SET
    canvas_width = EXCLUDED.canvas_width,
    canvas_height = EXCLUDED.canvas_height,
    grid_size = EXCLUDED.grid_size,
    fixtures = EXCLUDED.fixtures,
    updated_at = now(),
    updated_by = EXCLUDED.updated_by
  RETURNING * INTO v_layout_row;

  IF jsonb_typeof(v_tables) = 'array' THEN
    FOR v_table_item IN SELECT * FROM jsonb_array_elements(v_tables)
    LOOP
      v_idban := nullif(trim(coalesce(v_table_item->>'IDBAN', '')), '');
      IF v_idban IS NULL THEN
        CONTINUE;
      END IF;

      UPDATE public."DSBAN"
      SET
        pos_x = CASE WHEN v_table_item ? 'pos_x' THEN (v_table_item->>'pos_x')::numeric ELSE pos_x END,
        pos_y = CASE WHEN v_table_item ? 'pos_y' THEN (v_table_item->>'pos_y')::numeric ELSE pos_y END,
        width = CASE WHEN v_table_item ? 'width' THEN (v_table_item->>'width')::numeric ELSE width END,
        height = CASE WHEN v_table_item ? 'height' THEN (v_table_item->>'height')::numeric ELSE height END,
        shape = CASE WHEN v_table_item ? 'shape' THEN nullif(trim(coalesce(v_table_item->>'shape', '')), '') ELSE shape END,
        rotation = CASE WHEN v_table_item ? 'rotation' THEN coalesce((v_table_item->>'rotation')::integer, 0) ELSE rotation END
      WHERE "IDBAN" = v_idban;

      GET DIAGNOSTICS v_row_count = ROW_COUNT;
      v_updated_count := v_updated_count + v_row_count;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'layout', jsonb_build_object(
      'id', v_layout_row.id,
      'area_name', v_layout_row.area_name,
      'canvas_width', v_layout_row.canvas_width,
      'canvas_height', v_layout_row.canvas_height,
      'grid_size', v_layout_row.grid_size,
      'fixtures', v_layout_row.fixtures,
      'updated_at', v_layout_row.updated_at,
      'updated_by', v_layout_row.updated_by
    ),
    'updatedTablesCount', v_updated_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_floor_plan_layout(jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_floor_plan_layout(jsonb) TO service_role;

COMMIT;

-- ============================================================================
-- Rollback: 202612210001_interactive_floor_plan.down.sql
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.save_floor_plan_layout(jsonb);
DROP TABLE IF EXISTS public.floor_plan_layouts;

ALTER TABLE public."DSBAN"
  DROP CONSTRAINT IF EXISTS chk_dsban_shape,
  DROP CONSTRAINT IF EXISTS chk_dsban_rotation,
  DROP COLUMN IF EXISTS pos_x,
  DROP COLUMN IF EXISTS pos_y,
  DROP COLUMN IF EXISTS width,
  DROP COLUMN IF EXISTS height,
  DROP COLUMN IF EXISTS shape,
  DROP COLUMN IF EXISTS rotation;

COMMIT;

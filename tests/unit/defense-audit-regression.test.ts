import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import menuData from '@/data/DMHH.json';
import tableData from '@/data/DSBAN.json';
import { toActiveCatalog } from '@/lib/ai/catalog';
import { expandAliasesWithDict } from '@/lib/ai/aliases';
import { matchRuleBased } from '@/lib/ai/ruleEngine';

const activeCatalog = toActiveCatalog(menuData as Array<Record<string, unknown>>);
const activeTables = (tableData as Array<Record<string, unknown>>)
  .filter((t) => t['Trạng thái'] === 'Đang hoạt động' || !t['Trạng thái'])
  .map((t) => ({ id: String(t.IDBAN || ''), name: String(t['Tên bàn'] || '') }));

describe('Defense Audit Regression Suite (AUD-01 -> AUD-06)', () => {
  it('AUD-01: tsnt alias expands directly in single-pass and matches catalog item', () => {
    expect(expandAliasesWithDict('1 tsnt 70 đá')).toContain('tra sua topping thach cu nang');
    const res = matchRuleBased('1 tsnt 70 đá', activeCatalog, activeTables);
    expect(res.matched).toBe(true);
    expect(res.output?.action).toBe('add');
    expect(res.output?.items?.length).toBe(1);
    expect(res.output?.items?.[0]?.productId).toBe('SP021');
  });

  it('AUD-02: Sidebar always refreshes BOM count from API on mount (no stale localStorage trap)', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/sidebar.tsx'),
      'utf8'
    );
    expect(src).toContain('refreshBomCountFromApi()');
    expect(src).not.toContain('if (!readBomCount())');
  });

  it('AUD-03: usePOS resets table status to Trống when last cart item is removed or decremented', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/pos/hooks/usePOS.ts'),
      'utf8'
    );
    expect(src).toContain('const removeFromCart = useCallback');
    expect(src).toContain('const adjustQuantity = useCallback');
    expect(src).toContain("updateTableStatus(selectedTableId, 'Trống')");
  });

  it('AUD-04: POS ProductGrid uses 1-column list below xl with break-normal and CartSidebar header wraps cleanly', () => {
    const gridSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/pos/components/ProductGrid.tsx'),
      'utf8'
    );
    const cartSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/pos/components/CartSidebar.tsx'),
      'utf8'
    );
    expect(gridSrc).toContain('grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3');
    expect(gridSrc).toContain('break-normal');
    expect(cartSrc).toContain('flex-wrap justify-end');
  });

  it('AUD-05: GlobalAssistant resolves sub-routes (/reports/*, /inventory/*, /menu/*, /settings/*) instead of falling back to Dashboard', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/assistant/GlobalAssistant.tsx'),
      'utf8'
    );
    expect(src).toContain('function resolvePageContext(pathname: string)');
    expect(src).toContain("pathname.startsWith('/reports/')");
    expect(src).toContain("pathname.startsWith('/inventory/')");
    expect(src).toContain("'/menu/nguyenlieu'");
    expect(src).toContain("'/menu/cauhinhnguyenlieu'");
  });

  it('AUD-06: Bestsellers report normalizes unit casing consistently', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/reports/bestsellers/page.tsx'),
      'utf8'
    );
    expect(src).toContain(".trim().toLowerCase()");
  });
});

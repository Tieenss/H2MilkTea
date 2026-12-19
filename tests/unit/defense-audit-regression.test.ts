import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import menuData from '@/data/DMHH.json';
import tableData from '@/data/DSBAN.json';
import { toActiveCatalog } from '@/lib/ai/catalog';
import { expandAliasesWithDict } from '@/lib/ai/aliases';
import { matchRuleBased } from '@/lib/ai/ruleEngine';
import { computeBomItemCost, findBaristaRecipe } from '@/lib/inventory/bomHelpers';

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

  it('AUD-08: computeBomItemCost prevents inverted g->Kg conversion from producing billion-VND COGS', () => {
    // Normal: 25g on Kg (83,000đ/Kg) with correct convertedQty 0.025 -> 2,075đ
    expect(
      computeBomItemCost({
        unitCost: 83000,
        rawNeeded: 25,
        convertedQty: 0.025,
        conversionRate: 0.001,
        useUnit: 'g',
        stockUnit: 'Kg',
      })
    ).toBeCloseTo(2075, 1);

    // Inverted factor bug in DB: convertedQty saved as 25000 (25 * 1000) -> must auto-correct to 2,075đ (NOT 2,075,000,000đ)
    expect(
      computeBomItemCost({
        unitCost: 83000,
        rawNeeded: 25,
        convertedQty: 25000,
        conversionRate: 1000,
        useUnit: 'g',
        stockUnit: 'Kg',
      })
    ).toBeCloseTo(2075, 1);

    // Missing conversion: convertedQty = 25 (same as rawNeeded in g) on Kg -> must divide by 1000 -> 2,075đ
    expect(
      computeBomItemCost({
        unitCost: 83000,
        rawNeeded: 25,
        convertedQty: 25,
        useUnit: 'g',
        stockUnit: 'Kg',
      })
    ).toBeCloseTo(2075, 1);
  });

  it('AUD-09: EmployeeStats accounts for all non-management roles so adminCount + staffCount = totalEmployees', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/nhanvien/components/EmployeeStats.tsx'),
      'utf8'
    );
    expect(src).toContain('const staffCount = Math.max(0, totalEmployees - adminCount)');
  });

  it('AUD-10: GlobalAssistant does not hijack data queries like "doanh thu hôm nay" with client navigation', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/assistant/GlobalAssistant.tsx'),
      'utf8'
    );
    expect(src).toContain('looksLikeDataOrGuideQuestion');
    expect(src).not.toContain('(hasExplicitNavVerb || text.length < 22)');
  });

  it('AUD-11: Intentional logout sets h2_intentional_logout and prevents false ?kicked=true alert', () => {
    const authSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/authUtils.ts'), 'utf8');
    const hookSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useSingleActiveSession.ts'), 'utf8');
    expect(authSrc).toContain("sessionStorage.setItem('h2_intentional_logout'");
    expect(hookSrc).toContain("sessionStorage.getItem('h2_intentional_logout')");
  });

  it('AUD-12: /order sorts tables naturally and allows 2-line wrap for bar stool names', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/app/order/page.tsx'), 'utf8');
    expect(src).toContain("localeCompare(b.tableName, 'vi', { numeric: true })");
    expect(src).toContain('line-clamp-2 leading-tight');
  });

  it('AUD-15: InvoiceDataTable enables client-side pagination (25 rows/page default)', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/orders/components/InvoiceDataTable.tsx'),
      'utf8'
    );
    expect(src).toContain('getPaginationRowModel');
    expect(src).toContain('pageSize: 25');
  });

  it('AUD-16: useMaterialInventory guards each Promise.all query so summary KPI cards never stall', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/menu/nguyenlieu/hooks/useMaterialInventory.ts'),
      'utf8'
    );
    expect(src).toContain("authUtils.apiRequest('HOADONDETAIL', 'getall', {}).catch(() => [])");
  });

  it('AUD-17: /order/cart clarifies subtotal excludes VAT to align with POS checkout', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/order/cart/page.tsx'),
      'utf8'
    );
    expect(src).toContain('Chưa gồm VAT • Thanh toán tại quầy');
  });

  it('AUD-18: computeBomItemCost keeps sub-1 Kg quantities intact (prevents 1đ COGS on Cafe đen nóng/Cafe sữa đá)', () => {
    // 0.01 Kg coffee beans at 180,000đ/Kg = 1,800đ (even if useUnit was mis-saved as 'g' or convertedQty divided twice)
    expect(
      computeBomItemCost({
        unitCost: 180000,
        rawNeeded: 0.01,
        convertedQty: 0.00001,
        conversionRate: 1000,
        useUnit: 'g',
        stockUnit: 'Kg',
      })
    ).toBeCloseTo(1800, 1);
  });

  it('AUD-19: findBaristaRecipe resolves unified store_recipes.json guides for KDS and AI', () => {
    const tsdd = findBaristaRecipe('Trà sữa trân châu đường đen');
    expect(tsdd).not.toBeNull();
    expect(tsdd?.formulaNote).toContain('Size M');
    expect(tsdd?.allergens.length).toBeGreaterThan(0);

    const bacXiu = findBaristaRecipe('Bạc xỉu');
    expect(bacXiu).not.toBeNull();
    expect(bacXiu?.caffeineLevel).toBe('Cao');
  });
});

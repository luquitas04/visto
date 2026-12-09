import { ProductSort, StockStatus } from '@visto/contracts';
import { buildAdminProductWhere } from './admin-product.filters.js';

const BASE = { page: 1, pageSize: 20, sort: ProductSort.NEWEST };
const THRESHOLD = 10;

describe('buildAdminProductWhere', () => {
  it('has no visibility restriction and no isActive filter by default', () => {
    expect(buildAdminProductWhere(BASE, THRESHOLD)).toEqual({ AND: [] });
  });

  it('filters by isActive when provided, including false', () => {
    expect(buildAdminProductWhere({ ...BASE, isActive: false }, THRESHOLD).isActive).toBe(false);
    expect(buildAdminProductWhere({ ...BASE, isActive: true }, THRESHOLD).isActive).toBe(true);
  });

  it('expresses OUT as no active variant with stock', () => {
    const where = buildAdminProductWhere({ ...BASE, stockStatus: StockStatus.OUT }, THRESHOLD);
    expect(where.AND).toEqual([{ variants: { none: { isActive: true, stock: { gt: 0 } } } }]);
  });

  it('expresses LOW as not OUT and some active variant at or below the threshold', () => {
    const where = buildAdminProductWhere({ ...BASE, stockStatus: StockStatus.LOW }, THRESHOLD);
    expect(where.AND).toEqual([
      {
        AND: [
          { variants: { some: { isActive: true, stock: { gt: 0 } } } },
          { variants: { some: { isActive: true, stock: { lte: THRESHOLD } } } },
        ],
      },
    ]);
  });

  it('expresses IN_STOCK as stock somewhere and nothing at or below the threshold', () => {
    const where = buildAdminProductWhere({ ...BASE, stockStatus: StockStatus.IN_STOCK }, THRESHOLD);
    expect(where.AND).toEqual([
      {
        variants: {
          some: { isActive: true, stock: { gt: 0 } },
          none: { isActive: true, stock: { lte: THRESHOLD } },
        },
      },
    ]);
  });

  it('combines the stock status with the shared filters', () => {
    const where = buildAdminProductWhere(
      { ...BASE, search: 'ret', stockStatus: StockStatus.OUT },
      THRESHOLD,
    );
    expect(where.AND).toHaveLength(2);
  });
});

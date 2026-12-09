import { StockStatus } from '@visto/contracts';
import {
  getProductStockStatus,
  getTotalStock,
  getVariantStockStatus,
  isProductPurchasable,
  isVariantPurchasable,
} from './stock-status.js';

const THRESHOLD = 10;

describe('getVariantStockStatus', () => {
  it.each([
    [0, StockStatus.OUT],
    [1, StockStatus.LOW],
    [THRESHOLD, StockStatus.LOW],
    [THRESHOLD + 1, StockStatus.IN_STOCK],
  ])('maps stock %s to %s', (stock, expected) => {
    expect(getVariantStockStatus(stock, THRESHOLD)).toBe(expected);
  });
});

describe('getProductStockStatus', () => {
  it('is OUT without variants', () => {
    expect(getProductStockStatus([], THRESHOLD)).toBe(StockStatus.OUT);
  });

  it('is OUT when no active variant has stock', () => {
    const variants = [
      { isActive: true, stock: 0 },
      { isActive: false, stock: 50 },
    ];
    expect(getProductStockStatus(variants, THRESHOLD)).toBe(StockStatus.OUT);
  });

  it('is LOW when some active variant is at or below the threshold', () => {
    const variants = [
      { isActive: true, stock: 50 },
      { isActive: true, stock: THRESHOLD },
    ];
    expect(getProductStockStatus(variants, THRESHOLD)).toBe(StockStatus.LOW);
  });

  it('is LOW when one active variant is empty and another has stock', () => {
    const variants = [
      { isActive: true, stock: 0 },
      { isActive: true, stock: 50 },
    ];
    expect(getProductStockStatus(variants, THRESHOLD)).toBe(StockStatus.LOW);
  });

  it('ignores inactive variants with low stock', () => {
    const variants = [
      { isActive: true, stock: 50 },
      { isActive: false, stock: 1 },
    ];
    expect(getProductStockStatus(variants, THRESHOLD)).toBe(StockStatus.IN_STOCK);
  });

  it('is IN_STOCK when every active variant is above the threshold', () => {
    const variants = [
      { isActive: true, stock: 11 },
      { isActive: true, stock: 40 },
    ];
    expect(getProductStockStatus(variants, THRESHOLD)).toBe(StockStatus.IN_STOCK);
  });
});

describe('getTotalStock', () => {
  it('sums only active variants', () => {
    const variants = [
      { isActive: true, stock: 3 },
      { isActive: true, stock: 4 },
      { isActive: false, stock: 100 },
    ];
    expect(getTotalStock(variants)).toBe(7);
    expect(getTotalStock([])).toBe(0);
  });
});

describe('purchasable helpers', () => {
  it('requires an active product, an active variant and stock for a variant', () => {
    expect(isVariantPurchasable(true, { isActive: true, stock: 1 })).toBe(true);
    expect(isVariantPurchasable(false, { isActive: true, stock: 1 })).toBe(false);
    expect(isVariantPurchasable(true, { isActive: false, stock: 1 })).toBe(false);
    expect(isVariantPurchasable(true, { isActive: true, stock: 0 })).toBe(false);
  });

  it('requires an active product with an active variant that has stock', () => {
    expect(isProductPurchasable(true, [{ isActive: true, stock: 1 }])).toBe(true);
    expect(isProductPurchasable(false, [{ isActive: true, stock: 1 }])).toBe(false);
    expect(isProductPurchasable(true, [{ isActive: false, stock: 1 }])).toBe(false);
    expect(isProductPurchasable(true, [{ isActive: true, stock: 0 }])).toBe(false);
    expect(isProductPurchasable(true, [])).toBe(false);
  });
});

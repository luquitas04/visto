import { StockStatus } from '@visto/contracts';
import { buildProductRow, buildVariantRow } from '../../test/support/admin-rows.js';
import { toAdminProduct, toAdminVariant } from './admin-product.mapper.js';

describe('toAdminVariant', () => {
  it('maps stock status, purchasability and dates', () => {
    const variant = toAdminVariant(buildVariantRow({ stock: 3 }), true, 10);
    expect(variant).toMatchObject({
      stock: 3,
      stockStatus: StockStatus.LOW,
      isPurchasable: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    });
  });

  it('is not purchasable when the product is inactive', () => {
    expect(toAdminVariant(buildVariantRow(), false, 10).isPurchasable).toBe(false);
  });
});

describe('toAdminProduct', () => {
  it('includes inactive variants but counts only active ones', () => {
    const product = toAdminProduct(
      buildProductRow({
        variants: [
          buildVariantRow({ id: 'v1', stock: 20 }),
          buildVariantRow({ id: 'v2', stock: 5, isActive: false }),
        ],
      }),
      10,
    );
    expect(product.variants.map((variant) => variant.id)).toEqual(['v1', 'v2']);
    expect(product.totalStock).toBe(20);
    expect(product.stockStatus).toBe(StockStatus.IN_STOCK);
    expect(product.isPurchasable).toBe(true);
  });

  it('is OUT and not purchasable without active variants', () => {
    const product = toAdminProduct(buildProductRow({ variants: [] }), 10);
    expect(product.stockStatus).toBe(StockStatus.OUT);
    expect(product.isPurchasable).toBe(false);
    expect(product.totalStock).toBe(0);
  });

  it('is not purchasable when inactive', () => {
    expect(toAdminProduct(buildProductRow({ isActive: false }), 10).isPurchasable).toBe(false);
  });
});

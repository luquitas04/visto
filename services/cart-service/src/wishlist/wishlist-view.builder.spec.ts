import type { ProductSummary } from '@visto/contracts';
import { buildWishlistView } from './wishlist-view.builder.js';

function product(id: string, isPurchasable = true): ProductSummary {
  return { id, isPurchasable } as ProductSummary;
}

describe('buildWishlistView', () => {
  it('returns no items for no rows', () => {
    expect(buildWishlistView([], [])).toEqual({ items: [] });
  });

  it('keeps the row order and formats addedAt', () => {
    const rows = [
      { productId: 'b', createdAt: new Date('2026-02-01T00:00:00.000Z') },
      { productId: 'a', createdAt: new Date('2026-01-01T00:00:00.000Z') },
    ];
    const view = buildWishlistView(rows, [product('a'), product('b')]);
    expect(view.items.map((item) => item.product.id)).toEqual(['b', 'a']);
    expect(view.items[0]?.addedAt).toBe('2026-02-01T00:00:00.000Z');
  });

  it('skips rows whose product was not returned', () => {
    const rows = [
      { productId: 'a', createdAt: new Date() },
      { productId: 'gone', createdAt: new Date() },
    ];
    expect(buildWishlistView(rows, [product('a')]).items).toHaveLength(1);
  });

  it('keeps inactive products', () => {
    const rows = [{ productId: 'a', createdAt: new Date() }];
    const view = buildWishlistView(rows, [product('a', false)]);
    expect(view.items[0]?.product.isPurchasable).toBe(false);
  });
});

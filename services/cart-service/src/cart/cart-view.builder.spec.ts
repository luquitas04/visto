import type { VariantAvailability } from '@visto/contracts';
import { buildCartView, buildEmptyCartView } from './cart-view.builder.js';

function buildVariant(overrides: Partial<VariantAvailability> = {}): VariantAvailability {
  return {
    variantId: 'v1',
    productId: 'p1',
    productSlug: 'aviator',
    productName: 'Aviator',
    colorName: 'Negro',
    sku: 'AV-BK',
    imageUrl: 'https://img/1.jpg',
    unitPrice: 1000,
    stock: 5,
    isPurchasable: true,
    ...overrides,
  };
}

describe('buildCartView', () => {
  it('returns the empty view for no lines', () => {
    expect(buildCartView([], [])).toEqual(buildEmptyCartView());
    expect(buildEmptyCartView()).toEqual({
      items: [],
      itemCount: 0,
      subtotal: 0,
      hasUnavailableItems: false,
    });
  });

  it('maps catalog data and computes totals', () => {
    const view = buildCartView(
      [
        { variantId: 'v1', quantity: 2 },
        { variantId: 'v2', quantity: 1 },
      ],
      [buildVariant(), buildVariant({ variantId: 'v2', unitPrice: 500, imageUrl: null })],
    );
    expect(view.items).toHaveLength(2);
    expect(view.items[0]).toMatchObject({
      variantId: 'v1',
      quantity: 2,
      unitPrice: 1000,
      lineTotal: 2000,
      availableStock: 5,
      isPurchasable: true,
      productSlug: 'aviator',
    });
    expect(view.items[1]?.imageUrl).toBeNull();
    expect(view.subtotal).toBe(2500);
    expect(view.itemCount).toBe(3);
    expect(view.hasUnavailableItems).toBe(false);
  });

  it('excludes unavailable lines from the subtotal but counts them', () => {
    const view = buildCartView(
      [
        { variantId: 'v1', quantity: 1 },
        { variantId: 'v2', quantity: 2 },
      ],
      [buildVariant(), buildVariant({ variantId: 'v2', isPurchasable: false })],
    );
    expect(view.items[1]?.isPurchasable).toBe(false);
    expect(view.subtotal).toBe(1000);
    expect(view.itemCount).toBe(3);
    expect(view.hasUnavailableItems).toBe(true);
  });

  it('marks a line as not purchasable when quantity exceeds stock', () => {
    const view = buildCartView([{ variantId: 'v1', quantity: 6 }], [buildVariant({ stock: 5 })]);
    expect(view.items[0]).toMatchObject({ isPurchasable: false, lineTotal: 6000 });
    expect(view.subtotal).toBe(0);
    expect(view.hasUnavailableItems).toBe(true);
  });

  it('skips lines whose variant is missing from the catalog', () => {
    const view = buildCartView(
      [
        { variantId: 'gone', quantity: 4 },
        { variantId: 'v1', quantity: 1 },
      ],
      [buildVariant()],
    );
    expect(view.items.map((item) => item.variantId)).toEqual(['v1']);
    expect(view.itemCount).toBe(1);
  });
});

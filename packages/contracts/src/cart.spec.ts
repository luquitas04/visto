import { CART_RULES } from './cart';
import { CATALOG_RULES } from './catalog';

describe('cart rules', () => {
  it('fits a whole cart into a single stock reservation', () => {
    expect(CART_RULES.MAX_ITEMS).toBeLessThanOrEqual(CATALOG_RULES.MAX_ITEMS_PER_RESERVATION);
  });

  it('caps the quantity of a line at the maximum stock of a variant', () => {
    expect(CART_RULES.MAX_QUANTITY).toBe(CATALOG_RULES.MAX_STOCK);
  });

  it('fits a whole wishlist into a single product summaries request', () => {
    expect(CART_RULES.MAX_WISHLIST_ITEMS).toBeLessThanOrEqual(
      CATALOG_RULES.MAX_PRODUCT_SUMMARIES,
    );
  });
});

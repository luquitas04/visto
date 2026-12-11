import { CART_RULES } from '@visto/contracts';
import {
  ITEM_NOT_IN_CART_MESSAGE,
  MAX_ITEMS_REACHED_MESSAGE,
  buildInsufficientStockMessage,
} from '../src/cart/cart.constants.js';
import {
  buildMeta,
  createCartTestApp,
  expectRpcError,
  message,
  type CartTestApp,
} from './support/cart-test-app.js';

describe('cart handlers (integration)', () => {
  let app: CartTestApp;

  beforeAll(async () => {
    app = await createCartTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.resetData();
  });

  it('returns an empty cart for a new user', async () => {
    const view = await app.cart.getCart(message(buildMeta()));
    expect(view).toEqual({ items: [], itemCount: 0, subtotal: 0, hasUnavailableItems: false });
  });

  it('sums the quantity when the same variant is added twice', async () => {
    const meta = buildMeta();
    const variant = app.catalog.addVariant({ unitPrice: 2000 });
    await app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 2 }));
    const view = await app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 3 }));
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toMatchObject({ quantity: 5, lineTotal: 10000 });
    expect(view.subtotal).toBe(10000);
    expect(view.itemCount).toBe(5);
    expect(await app.prisma.cartItem.count({ where: { userId: meta.userId } })).toBe(1);
  });

  it('rejects quantities above stock with 409', async () => {
    const meta = buildMeta();
    const variant = app.catalog.addVariant({ stock: 4 });
    await app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 3 }));
    await expectRpcError(
      app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 2 })),
      409,
      buildInsufficientStockMessage(4),
    );
    const view = await app.cart.getCart(message(meta));
    expect(view.items[0]?.quantity).toBe(3);
  });

  it('rejects unknown and unavailable variants', async () => {
    const meta = buildMeta();
    const inactive = app.catalog.addVariant({ isPurchasable: false });
    await expectRpcError(
      app.cart.addItem(message(meta, { variantId: inactive.variantId, quantity: 1 })),
      409,
    );
    await expectRpcError(
      app.cart.addItem(message(meta, { variantId: crypto.randomUUID(), quantity: 1 })),
      404,
    );
  });

  it('enforces MAX_ITEMS only for new lines', async () => {
    const meta = buildMeta();
    const variants = Array.from({ length: CART_RULES.MAX_ITEMS + 1 }, () =>
      app.catalog.addVariant(),
    );
    for (const variant of variants.slice(0, CART_RULES.MAX_ITEMS)) {
      await app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 1 }));
    }
    await expectRpcError(
      app.cart.addItem(
        message(meta, { variantId: variants[CART_RULES.MAX_ITEMS]!.variantId, quantity: 1 }),
      ),
      409,
      MAX_ITEMS_REACHED_MESSAGE,
    );
    const view = await app.cart.addItem(
      message(meta, { variantId: variants[0]!.variantId, quantity: 1 }),
    );
    expect(view.items).toHaveLength(CART_RULES.MAX_ITEMS);
    expect(view.items[0]?.quantity).toBe(2);
  });

  it('updates, removes and clears lines', async () => {
    const meta = buildMeta();
    const first = app.catalog.addVariant({ stock: 8 });
    const second = app.catalog.addVariant();
    await app.cart.addItem(message(meta, { variantId: first.variantId, quantity: 1 }));
    await app.cart.addItem(message(meta, { variantId: second.variantId, quantity: 1 }));

    const updated = await app.cart.updateItem(
      message(meta, { variantId: first.variantId, quantity: 7 }),
    );
    expect(updated.items.map((item) => item.quantity)).toEqual([7, 1]);

    await expectRpcError(
      app.cart.updateItem(message(meta, { variantId: first.variantId, quantity: 9 })),
      409,
      buildInsufficientStockMessage(8),
    );
    await expectRpcError(
      app.cart.updateItem(message(meta, { variantId: crypto.randomUUID(), quantity: 1 })),
      404,
      ITEM_NOT_IN_CART_MESSAGE,
    );

    const removed = await app.cart.removeItem(message(meta, { variantId: first.variantId }));
    expect(removed.items.map((item) => item.variantId)).toEqual([second.variantId]);
    const removedAgain = await app.cart.removeItem(message(meta, { variantId: first.variantId }));
    expect(removedAgain.items).toHaveLength(1);

    const cleared = await app.cart.clear(message(meta));
    expect(cleared.items).toEqual([]);
    expect((await app.cart.getCart(message(meta))).items).toEqual([]);
  });

  it('excludes unavailable lines from the subtotal', async () => {
    const meta = buildMeta();
    const ok = app.catalog.addVariant({ unitPrice: 1000 });
    const shrinking = app.catalog.addVariant({ unitPrice: 5000, stock: 5 });
    await app.cart.addItem(message(meta, { variantId: ok.variantId, quantity: 2 }));
    await app.cart.addItem(message(meta, { variantId: shrinking.variantId, quantity: 4 }));
    app.catalog.variants.set(shrinking.variantId, { ...shrinking, stock: 1 });

    const view = await app.cart.getCart(message(meta));
    expect(view.subtotal).toBe(2000);
    expect(view.itemCount).toBe(6);
    expect(view.hasUnavailableItems).toBe(true);
    expect(view.items.find((item) => item.variantId === shrinking.variantId)?.isPurchasable).toBe(
      false,
    );
  });

  it('keeps carts isolated between users', async () => {
    const alice = buildMeta();
    const bob = buildMeta();
    const variant = app.catalog.addVariant();
    await app.cart.addItem(message(alice, { variantId: variant.variantId, quantity: 3 }));
    await app.cart.addItem(message(bob, { variantId: variant.variantId, quantity: 1 }));

    await app.cart.clear(message(bob));
    const aliceView = await app.cart.getCart(message(alice));
    expect(aliceView.items[0]?.quantity).toBe(3);
    await expectRpcError(
      app.cart.updateItem(message(bob, { variantId: variant.variantId, quantity: 1 })),
      404,
      ITEM_NOT_IN_CART_MESSAGE,
    );
  });

  it('propagates the 503 error of the catalog', async () => {
    const meta = buildMeta();
    const variant = app.catalog.addVariant();
    await app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 1 }));
    app.catalog.failWithUnavailable();
    await expectRpcError(app.cart.getCart(message(meta)), 503);
    await expectRpcError(
      app.cart.addItem(message(meta, { variantId: variant.variantId, quantity: 1 })),
      503,
    );
  });
});

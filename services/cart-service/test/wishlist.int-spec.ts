import { CART_RULES } from '@visto/contracts';
import { WISHLIST_FULL_MESSAGE } from '../src/wishlist/wishlist.constants.js';
import {
  buildMeta,
  createCartTestApp,
  expectRpcError,
  message,
  type CartTestApp,
} from './support/cart-test-app.js';

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

describe('wishlist handlers (integration)', () => {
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

  it('adds idempotently and lists the most recent first', async () => {
    const meta = buildMeta();
    const first = app.catalog.addProduct();
    const second = app.catalog.addProduct();
    await app.wishlist.addItem(message(meta, { productId: first.id }));
    await pause();
    await app.wishlist.addItem(message(meta, { productId: second.id }));
    await app.wishlist.addItem(message(meta, { productId: first.id }));

    const view = await app.wishlist.get(message(meta));
    expect(view.items.map((item) => item.product.id)).toEqual([second.id, first.id]);
    expect(await app.prisma.wishlistItem.count({ where: { userId: meta.userId } })).toBe(2);
  });

  it('returns 404 for an unknown product', async () => {
    await expectRpcError(
      app.wishlist.addItem(message(buildMeta(), { productId: crypto.randomUUID() })),
      404,
    );
  });

  it('shows inactive products as not purchasable', async () => {
    const meta = buildMeta();
    const product = app.catalog.addProduct({ isPurchasable: false });
    const view = await app.wishlist.addItem(message(meta, { productId: product.id }));
    expect(view.items[0]?.product.isPurchasable).toBe(false);
  });

  it('removes idempotently', async () => {
    const meta = buildMeta();
    const product = app.catalog.addProduct();
    await app.wishlist.addItem(message(meta, { productId: product.id }));
    expect((await app.wishlist.removeItem(message(meta, { productId: product.id }))).items).toEqual(
      [],
    );
    expect((await app.wishlist.removeItem(message(meta, { productId: product.id }))).items).toEqual(
      [],
    );
  });

  it('rejects new products when the wishlist is full but keeps adding idempotent', async () => {
    const meta = buildMeta();
    const products = Array.from({ length: CART_RULES.MAX_WISHLIST_ITEMS + 1 }, () =>
      app.catalog.addProduct(),
    );
    await app.prisma.wishlistItem.createMany({
      data: products
        .slice(0, CART_RULES.MAX_WISHLIST_ITEMS)
        .map((product) => ({ userId: meta.userId!, productId: product.id })),
    });
    await expectRpcError(
      app.wishlist.addItem(
        message(meta, { productId: products[CART_RULES.MAX_WISHLIST_ITEMS]!.id }),
      ),
      409,
      WISHLIST_FULL_MESSAGE,
    );
    const view = await app.wishlist.addItem(message(meta, { productId: products[0]!.id }));
    expect(view.items).toHaveLength(CART_RULES.MAX_WISHLIST_ITEMS);
  });

  it('isolates wishlists between users', async () => {
    const alice = buildMeta();
    const bob = buildMeta();
    const product = app.catalog.addProduct();
    await app.wishlist.addItem(message(alice, { productId: product.id }));
    expect((await app.wishlist.get(message(bob))).items).toEqual([]);
    await app.wishlist.removeItem(message(bob, { productId: product.id }));
    expect((await app.wishlist.get(message(alice))).items).toHaveLength(1);
  });

  it('propagates the 503 error of the catalog', async () => {
    const meta = buildMeta();
    const product = app.catalog.addProduct();
    await app.wishlist.addItem(message(meta, { productId: product.id }));
    app.catalog.failWithUnavailable();
    await expectRpcError(app.wishlist.get(message(meta)), 503);
    await expectRpcError(
      app.wishlist.addItem(message(meta, { productId: app.catalog.addProduct().id })),
      503,
    );
  });
});

import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import { CART_RULES, Role, type MessageMeta, type ProductSummary } from '@visto/contracts';
import type { CatalogClient } from '../catalog/catalog-client.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { WISHLIST_FULL_MESSAGE, WISHLIST_PRODUCT_NOT_FOUND_MESSAGE } from './wishlist.constants.js';
import { WishlistService } from './wishlist.service.js';

const meta: MessageMeta = { correlationId: 'c-1', userId: 'u1', role: Role.CUSTOMER };
const createdAt = new Date('2026-01-01T00:00:00.000Z');

function product(id: string): ProductSummary {
  return { id, isPurchasable: true } as ProductSummary;
}

function buildSetup() {
  const wishlistItem = {
    findUnique: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue(null),
    findMany: jest.fn<(args: unknown) => Promise<unknown[]>>().mockResolvedValue([]),
    count: jest.fn<(args: unknown) => Promise<number>>().mockResolvedValue(0),
    createMany: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({ count: 1 }),
    deleteMany: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({ count: 1 }),
  };
  const catalog = {
    getProductSummaries:
      jest.fn<(ids: string[], meta: MessageMeta) => Promise<ProductSummary[]>>(),
  };
  catalog.getProductSummaries.mockImplementation((ids) => Promise.resolve(ids.map(product)));
  const service = new WishlistService(
    { wishlistItem } as unknown as PrismaService,
    catalog as unknown as CatalogClient,
  );
  return { service, wishlistItem, catalog };
}

async function catchRpcError(promise: Promise<unknown>): Promise<RpcException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RpcException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected promise to reject');
}

describe('WishlistService', () => {
  it('rejects with 401 when there is no user', async () => {
    const { service } = buildSetup();
    const noUser: MessageMeta = { correlationId: 'c-1' };
    for (const call of [
      () => service.get(noUser),
      () => service.addItem({ productId: 'p1' }, noUser),
      () => service.removeItem({ productId: 'p1' }, noUser),
    ]) {
      const error = await catchRpcError(call());
      expect(error.getError()).toMatchObject({ statusCode: 401 });
    }
  });

  it('returns an empty view without calling catalog', async () => {
    const { service, catalog } = buildSetup();
    await expect(service.get(meta)).resolves.toEqual({ items: [] });
    expect(catalog.getProductSummaries).not.toHaveBeenCalled();
  });

  it('lists the most recent first and builds the view', async () => {
    const { service, wishlistItem, catalog } = buildSetup();
    wishlistItem.findMany.mockResolvedValue([
      { productId: 'b', createdAt },
      { productId: 'a', createdAt },
    ]);
    const view = await service.get(meta);
    expect(wishlistItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' }, orderBy: { createdAt: 'desc' } }),
    );
    expect(catalog.getProductSummaries).toHaveBeenCalledWith(['b', 'a'], meta);
    expect(view.items.map((item) => item.product.id)).toEqual(['b', 'a']);
  });

  it('is idempotent when the item already exists and skips catalog existence check', async () => {
    const { service, wishlistItem, catalog } = buildSetup();
    wishlistItem.findUnique.mockResolvedValue({ id: 'w1' });
    wishlistItem.findMany.mockResolvedValue([{ productId: 'p1', createdAt }]);
    const view = await service.addItem({ productId: 'p1' }, meta);
    expect(wishlistItem.createMany).not.toHaveBeenCalled();
    expect(catalog.getProductSummaries).toHaveBeenCalledTimes(1);
    expect(catalog.getProductSummaries).toHaveBeenCalledWith(['p1'], meta);
    expect(view.items).toHaveLength(1);
  });

  it('adds a new product and returns the view', async () => {
    const { service, wishlistItem } = buildSetup();
    wishlistItem.findMany.mockResolvedValue([{ productId: 'p1', createdAt }]);
    const view = await service.addItem({ productId: 'p1' }, meta);
    expect(wishlistItem.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', productId: 'p1' }],
      skipDuplicates: true,
    });
    expect(view.items[0]?.product.id).toBe('p1');
  });

  it('rejects an unknown product with 404', async () => {
    const { service, wishlistItem, catalog } = buildSetup();
    catalog.getProductSummaries.mockResolvedValue([]);
    const error = await catchRpcError(service.addItem({ productId: 'p1' }, meta));
    expect(error.getError()).toMatchObject({
      statusCode: 404,
      message: WISHLIST_PRODUCT_NOT_FOUND_MESSAGE,
    });
    expect(wishlistItem.createMany).not.toHaveBeenCalled();
  });

  it('rejects with 409 when the wishlist is full', async () => {
    const { service, wishlistItem } = buildSetup();
    wishlistItem.count.mockResolvedValue(CART_RULES.MAX_WISHLIST_ITEMS);
    const error = await catchRpcError(service.addItem({ productId: 'p1' }, meta));
    expect(error.getError()).toMatchObject({ statusCode: 409, message: WISHLIST_FULL_MESSAGE });
    expect(wishlistItem.createMany).not.toHaveBeenCalled();
  });

  it('stays idempotent when a concurrent insert wins the race', async () => {
    const { service, wishlistItem } = buildSetup();
    wishlistItem.createMany.mockResolvedValue({ count: 0 });
    wishlistItem.findMany.mockResolvedValue([{ productId: 'p1', createdAt }]);
    const view = await service.addItem({ productId: 'p1' }, meta);
    expect(view.items).toHaveLength(1);
  });

  it('removes idempotently and returns the view', async () => {
    const { service, wishlistItem } = buildSetup();
    wishlistItem.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.removeItem({ productId: 'p1' }, meta)).resolves.toEqual({ items: [] });
    expect(wishlistItem.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', productId: 'p1' },
    });
  });

  it('propagates a catalog 503', async () => {
    const { service, wishlistItem, catalog } = buildSetup();
    wishlistItem.findMany.mockResolvedValue([{ productId: 'p1', createdAt }]);
    const unavailable = new RpcException({ statusCode: 503, message: 'down' });
    catalog.getProductSummaries.mockRejectedValue(unavailable);
    await expect(service.get(meta)).rejects.toBe(unavailable);
  });
});

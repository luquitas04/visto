import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import {
  CART_RULES,
  Role,
  type MessageMeta,
  type VariantAvailability,
} from '@visto/contracts';
import type { CatalogClient } from '../catalog/catalog-client.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  INVALID_QUANTITY_MESSAGE,
  ITEM_NOT_IN_CART_MESSAGE,
  MAX_ITEMS_REACHED_MESSAGE,
  VARIANT_NOT_AVAILABLE_MESSAGE,
  VARIANT_NOT_FOUND_MESSAGE,
  buildInsufficientStockMessage,
} from './cart.constants.js';
import { CartService } from './cart.service.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const key = { userId_variantId: { userId: 'u1', variantId: 'v1' } };

function buildVariant(overrides: Partial<VariantAvailability> = {}): VariantAvailability {
  return {
    variantId: 'v1',
    productId: 'p1',
    productSlug: 'aviator',
    productName: 'Aviator',
    colorName: 'Negro',
    sku: 'AV-BK',
    imageUrl: null,
    unitPrice: 1000,
    stock: 5,
    isPurchasable: true,
    ...overrides,
  };
}

function setup() {
  const cartItem = {
    findMany: jest.fn<(args: unknown) => Promise<{ variantId: string; quantity: number }[]>>(),
    findUnique: jest.fn<(args: unknown) => Promise<{ quantity: number } | null>>(),
    count: jest.fn<(args: unknown) => Promise<number>>(),
    upsert: jest.fn<(args: unknown) => Promise<unknown>>(),
    updateMany: jest.fn<(args: unknown) => Promise<{ count: number }>>(),
    deleteMany: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  cartItem.findMany.mockResolvedValue([]);
  cartItem.findUnique.mockResolvedValue(null);
  cartItem.count.mockResolvedValue(0);
  cartItem.upsert.mockResolvedValue({});
  cartItem.updateMany.mockResolvedValue({ count: 1 });
  cartItem.deleteMany.mockResolvedValue({ count: 0 });
  const getVariants = jest.fn<CatalogClient['getVariants']>().mockResolvedValue([buildVariant()]);
  const service = new CartService({ cartItem } as unknown as PrismaService, {
    getVariants,
  } as unknown as CatalogClient);
  return { service, cartItem, getVariants };
}

async function expectRpcError(promise: Promise<unknown>, statusCode: number, message: string) {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(RpcException);
  expect((error as RpcException).getError()).toMatchObject({ statusCode, message });
}

describe('CartService', () => {
  describe('authentication', () => {
    it('rejects every operation without userId with 401', async () => {
      const { service, cartItem, getVariants } = setup();
      const anonymous: MessageMeta = { correlationId: 'c' };
      const calls = [
        () => service.getCart(anonymous),
        () => service.addItem(anonymous, { variantId: 'v1', quantity: 1 }),
        () => service.updateItem(anonymous, { variantId: 'v1', quantity: 1 }),
        () => service.removeItem(anonymous, { variantId: 'v1' }),
        () => service.clear(anonymous),
      ];
      for (const call of calls) {
        await expect(Promise.resolve().then(call)).rejects.toBeInstanceOf(RpcException);
      }
      expect(cartItem.findMany).not.toHaveBeenCalled();
      expect(getVariants).not.toHaveBeenCalled();
    });
  });

  describe('getCart', () => {
    it('returns the empty view without calling catalog', async () => {
      const { service, getVariants } = setup();
      const view = await service.getCart(meta);
      expect(view.items).toEqual([]);
      expect(getVariants).not.toHaveBeenCalled();
    });

    it('queries once by createdAt and builds the view', async () => {
      const { service, cartItem, getVariants } = setup();
      cartItem.findMany.mockResolvedValue([
        { variantId: 'v1', quantity: 2 },
        { variantId: 'v2', quantity: 1 },
      ]);
      getVariants.mockResolvedValue([buildVariant(), buildVariant({ variantId: 'v2' })]);
      const view = await service.getCart(meta);
      expect(cartItem.findMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
        orderBy: { createdAt: 'asc' },
      });
      expect(getVariants).toHaveBeenCalledTimes(1);
      expect(getVariants).toHaveBeenCalledWith(['v1', 'v2'], meta);
      expect(view.itemCount).toBe(3);
      expect(view.subtotal).toBe(3000);
    });

    it('propagates a catalog 503', async () => {
      const { service, cartItem, getVariants } = setup();
      cartItem.findMany.mockResolvedValue([{ variantId: 'v1', quantity: 1 }]);
      getVariants.mockRejectedValue(new RpcException({ statusCode: 503, message: 'down' }));
      await expectRpcError(service.getCart(meta), 503, 'down');
    });
  });

  describe('addItem', () => {
    it('creates a new line and returns the view', async () => {
      const { service, cartItem, getVariants } = setup();
      cartItem.findMany.mockResolvedValue([{ variantId: 'v1', quantity: 2 }]);
      const view = await service.addItem(meta, { variantId: 'v1', quantity: 2 });
      expect(getVariants).toHaveBeenCalledWith(['v1'], meta);
      expect(cartItem.upsert).toHaveBeenCalledWith({
        where: key,
        create: { userId: 'u1', variantId: 'v1', quantity: 2 },
        update: { quantity: 2 },
      });
      expect(view.items[0]?.quantity).toBe(2);
    });

    it('upserts the summed quantity for an existing line', async () => {
      const { service, cartItem } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 2 });
      await service.addItem(meta, { variantId: 'v1', quantity: 3 });
      expect(cartItem.upsert).toHaveBeenCalledWith({
        where: key,
        create: { userId: 'u1', variantId: 'v1', quantity: 5 },
        update: { quantity: 5 },
      });
    });

    it('rejects invalid quantities with 400', async () => {
      const { service, cartItem } = setup();
      for (const quantity of [0, -1, 1.5, Number.NaN]) {
        await expectRpcError(
          service.addItem(meta, { variantId: 'v1', quantity }),
          400,
          INVALID_QUANTITY_MESSAGE,
        );
      }
      expect(cartItem.upsert).not.toHaveBeenCalled();
    });

    it('returns 404 when the variant does not exist', async () => {
      const { service, getVariants } = setup();
      getVariants.mockResolvedValue([]);
      await expectRpcError(
        service.addItem(meta, { variantId: 'v1', quantity: 1 }),
        404,
        VARIANT_NOT_FOUND_MESSAGE,
      );
    });

    it('returns 409 when the variant is not purchasable', async () => {
      const { service, getVariants } = setup();
      getVariants.mockResolvedValue([buildVariant({ isPurchasable: false })]);
      await expectRpcError(
        service.addItem(meta, { variantId: 'v1', quantity: 1 }),
        409,
        VARIANT_NOT_AVAILABLE_MESSAGE,
      );
    });

    it('returns 409 with the stock when the new total exceeds it', async () => {
      const { service, cartItem } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 4 });
      await expectRpcError(
        service.addItem(meta, { variantId: 'v1', quantity: 2 }),
        409,
        buildInsufficientStockMessage(5),
      );
      expect(cartItem.upsert).not.toHaveBeenCalled();
    });

    it('returns 409 when exceeding the maximum quantity', async () => {
      const { service, getVariants } = setup();
      getVariants.mockResolvedValue([buildVariant({ stock: CART_RULES.MAX_QUANTITY + 10 })]);
      const error = await service
        .addItem(meta, { variantId: 'v1', quantity: CART_RULES.MAX_QUANTITY + 1 })
        .catch((caught: unknown) => caught);
      expect((error as RpcException).getError()).toMatchObject({ statusCode: 409 });
    });

    it('enforces MAX_ITEMS only for new lines', async () => {
      const { service, cartItem } = setup();
      cartItem.count.mockResolvedValue(CART_RULES.MAX_ITEMS);
      await expectRpcError(
        service.addItem(meta, { variantId: 'v1', quantity: 1 }),
        409,
        MAX_ITEMS_REACHED_MESSAGE,
      );
      expect(cartItem.upsert).not.toHaveBeenCalled();

      cartItem.findUnique.mockResolvedValue({ quantity: 1 });
      await service.addItem(meta, { variantId: 'v1', quantity: 1 });
      expect(cartItem.upsert).toHaveBeenCalledTimes(1);
    });

    it('propagates a catalog 503', async () => {
      const { service, getVariants } = setup();
      getVariants.mockRejectedValue(new RpcException({ statusCode: 503, message: 'down' }));
      await expectRpcError(service.addItem(meta, { variantId: 'v1', quantity: 1 }), 503, 'down');
    });
  });

  describe('updateItem', () => {
    it('sets the absolute quantity', async () => {
      const { service, cartItem } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 1 });
      await service.updateItem(meta, { variantId: 'v1', quantity: 4 });
      expect(cartItem.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', variantId: 'v1' },
        data: { quantity: 4 },
      });
    });

    it('returns 404 when the line is not in the cart', async () => {
      const { service, getVariants } = setup();
      await expectRpcError(
        service.updateItem(meta, { variantId: 'v1', quantity: 1 }),
        404,
        ITEM_NOT_IN_CART_MESSAGE,
      );
      expect(getVariants).not.toHaveBeenCalled();
    });

    it('returns 404 when the line is deleted concurrently before the update', async () => {
      const { service, cartItem } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 1 });
      cartItem.updateMany.mockResolvedValue({ count: 0 });
      await expectRpcError(
        service.updateItem(meta, { variantId: 'v1', quantity: 2 }),
        404,
        ITEM_NOT_IN_CART_MESSAGE,
      );
    });

    it('rejects invalid quantities with 400', async () => {
      const { service } = setup();
      await expectRpcError(
        service.updateItem(meta, { variantId: 'v1', quantity: 0 }),
        400,
        INVALID_QUANTITY_MESSAGE,
      );
    });

    it('returns 409 when the variant is not purchasable', async () => {
      const { service, cartItem, getVariants } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 1 });
      getVariants.mockResolvedValue([buildVariant({ isPurchasable: false })]);
      await expectRpcError(
        service.updateItem(meta, { variantId: 'v1', quantity: 1 }),
        409,
        VARIANT_NOT_AVAILABLE_MESSAGE,
      );
    });

    it('returns 409 when the quantity exceeds stock', async () => {
      const { service, cartItem } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 1 });
      await expectRpcError(
        service.updateItem(meta, { variantId: 'v1', quantity: 6 }),
        409,
        buildInsufficientStockMessage(5),
      );
      expect(cartItem.updateMany).not.toHaveBeenCalled();
    });

    it('returns 404 when the variant vanished from the catalog', async () => {
      const { service, cartItem, getVariants } = setup();
      cartItem.findUnique.mockResolvedValue({ quantity: 1 });
      getVariants.mockResolvedValue([]);
      await expectRpcError(
        service.updateItem(meta, { variantId: 'v1', quantity: 1 }),
        404,
        VARIANT_NOT_FOUND_MESSAGE,
      );
    });
  });

  describe('removeItem', () => {
    it('deletes idempotently and returns the view', async () => {
      const { service, cartItem, getVariants } = setup();
      const view = await service.removeItem(meta, { variantId: 'v1' });
      expect(cartItem.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1', variantId: 'v1' },
      });
      expect(view.items).toEqual([]);
      expect(getVariants).not.toHaveBeenCalled();
    });
  });

  describe('clear', () => {
    it('deletes all lines and returns the empty view without calling catalog', async () => {
      const { service, cartItem, getVariants } = setup();
      const view = await service.clear(meta);
      expect(cartItem.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
      expect(view).toEqual({ items: [], itemCount: 0, subtotal: 0, hasUnavailableItems: false });
      expect(getVariants).not.toHaveBeenCalled();
    });
  });
});

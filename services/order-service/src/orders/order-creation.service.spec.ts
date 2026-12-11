import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import {
  EVENTS,
  OrderCancelReason,
  Role,
  type CartItemView,
  type CartView,
} from '@visto/contracts';
import { buildRpcErrorBody } from '@visto/nest-common';
import type { PinoLogger } from 'nestjs-pino';
import type { CartClient } from '../clients/cart-client.service.js';
import type { CatalogClient } from '../clients/catalog-client.service.js';
import type { PaymentClient } from '../clients/payment-client.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OrderCreationService } from './order-creation.service.js';
import { LifecycleOutcome, type OrderLifecycleService } from './order-lifecycle.service.js';
import { ALREADY_PAID, type PendingOrderCanceller } from './pending-order-canceller.service.js';

const meta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const SESSION_EXPIRES_AT = '2030-01-01T00:30:00.000Z';
const session = {
  paymentId: 'p1',
  sessionId: 'cs_1',
  checkoutUrl: 'https://checkout/cs_1',
  expiresAt: SESSION_EXPIRES_AT,
};

function item(overrides: Partial<CartItemView> = {}): CartItemView {
  return {
    variantId: 'v1',
    productId: 'p1',
    productSlug: 'classic',
    productName: 'Classic',
    colorName: 'Black',
    sku: 'CL-BLK',
    imageUrl: 'https://img/1.png',
    quantity: 2,
    unitPrice: 1000,
    lineTotal: 2000,
    availableStock: 10,
    isPurchasable: true,
    ...overrides,
  };
}

function cartOf(items: CartItemView[], hasUnavailableItems = false): CartView {
  return {
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal: items.reduce((sum, i) => sum + i.lineTotal, 0),
    hasUnavailableItems,
  };
}

function remoteError(statusCode: number, message = 'remote'): RpcException {
  return new RpcException(buildRpcErrorBody(statusCode, message));
}

function build() {
  const findMany = jest.fn<(args: unknown) => Promise<unknown[]>>(() => Promise.resolve([]));
  const create = jest.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve({}));
  const update = jest.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve({}));
  const getCart = jest.fn<(...args: unknown[]) => Promise<CartView>>(() =>
    Promise.resolve(cartOf([item(), item({ variantId: 'v2', quantity: 1, lineTotal: 1000 })])),
  );
  const reserveStock = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const releaseStock = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const createCheckoutSession = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve(session),
  );
  const cancel = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve(LifecycleOutcome.TRANSITIONED),
  );
  const cancelPending = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve(LifecycleOutcome.TRANSITIONED),
  );
  const publish = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const logger = { setContext: jest.fn(), error: jest.fn(), warn: jest.fn() };
  const service = new OrderCreationService(
    { order: { findMany, create, update } } as unknown as PrismaService,
    { reserveStock, releaseStock } as unknown as CatalogClient,
    { getCart } as unknown as CartClient,
    { createCheckoutSession } as unknown as PaymentClient,
    { cancel } as unknown as OrderLifecycleService,
    { cancelPending } as unknown as PendingOrderCanceller,
    { publish } as never,
    logger as unknown as PinoLogger,
  );
  return {
    service,
    findMany,
    create,
    update,
    getCart,
    reserveStock,
    releaseStock,
    createCheckoutSession,
    cancel,
    cancelPending,
    publish,
    logger,
  };
}

async function expectConflict(promise: Promise<unknown>, message: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({
    error: { statusCode: 409, message },
  });
}

describe('OrderCreationService.create', () => {
  it('rejects a request without user id', async () => {
    const ctx = build();
    await expect(ctx.service.create({ correlationId: 'c' })).rejects.toMatchObject({
      error: { statusCode: 401 },
    });
  });

  it('creates the order, reserves stock, opens the session and returns the result', async () => {
    const ctx = build();
    const result = await ctx.service.create(meta);

    const reserve = ctx.reserveStock.mock.calls[0] as [
      { orderId: string; items: unknown[] },
      unknown,
    ];
    const orderId = reserve[0].orderId;
    expect(reserve[0].items).toEqual([
      { variantId: 'v1', quantity: 2 },
      { variantId: 'v2', quantity: 1 },
    ]);
    expect(reserve[1]).toBe(meta);

    const createArgs = ctx.create.mock.calls[0]?.[0] as {
      data: { id: string; status: string; total: number; itemCount: number; expiresAt: Date; items: { create: unknown[] } };
    };
    expect(createArgs.data).toMatchObject({
      id: orderId,
      userId: 'u1',
      status: 'PENDING_PAYMENT',
      total: 3000,
      itemCount: 3,
    });
    expect(createArgs.data.items.create[0]).toEqual({
      variantId: 'v1',
      productId: 'p1',
      productSlug: 'classic',
      productName: 'Classic',
      colorName: 'Black',
      sku: 'CL-BLK',
      imageUrl: 'https://img/1.png',
      unitPrice: 1000,
      quantity: 2,
      lineTotal: 2000,
    });
    const windowMs = createArgs.data.expiresAt.getTime() - Date.now();
    expect(windowMs).toBeGreaterThan(29 * 60_000);
    expect(windowMs).toBeLessThanOrEqual(30 * 60_000);

    const checkout = ctx.createCheckoutSession.mock.calls[0] as [
      { orderId: string; items: unknown[]; total: number; expiresAt: string },
      unknown,
    ];
    expect(checkout[0].orderId).toBe(orderId);
    expect(checkout[0].total).toBe(3000);
    expect(checkout[0].items[0]).toEqual({
      name: 'Classic - Black',
      unitPrice: 1000,
      quantity: 2,
      imageUrl: 'https://img/1.png',
    });
    expect(checkout[0].expiresAt).toBe(createArgs.data.expiresAt.toISOString());
    expect(checkout[1]).toBe(meta);

    expect(ctx.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: { checkoutSessionId: 'cs_1', expiresAt: new Date(SESSION_EXPIRES_AT) },
    });
    expect(ctx.publish).toHaveBeenCalledWith(
      EVENTS.ORDER_CREATED,
      { orderId, userId: 'u1', total: 3000, items: reserve[0].items },
      { correlationId: 'corr-1' },
    );
    expect(result).toEqual({
      orderId,
      checkoutUrl: 'https://checkout/cs_1',
      expiresAt: SESSION_EXPIRES_AT,
    });
  });

  it('looks up only the pending orders of the user', async () => {
    const ctx = build();
    await ctx.service.create(meta);
    expect(ctx.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1', status: 'PENDING_PAYMENT' },
      select: { id: true },
    });
  });

  describe('replacing previous pending orders', () => {
    it.each([LifecycleOutcome.TRANSITIONED, LifecycleOutcome.IGNORED])(
      'replaces each pending order (%s) and continues',
      async (outcome) => {
        const ctx = build();
        ctx.findMany.mockResolvedValue([{ id: 'old1' }, { id: 'old2' }]);
        ctx.cancelPending.mockResolvedValue(outcome);
        await ctx.service.create(meta);
        expect(ctx.cancelPending).toHaveBeenNthCalledWith(
          1,
          'old1',
          OrderCancelReason.REPLACED,
          meta,
        );
        expect(ctx.cancelPending).toHaveBeenNthCalledWith(
          2,
          'old2',
          OrderCancelReason.REPLACED,
          meta,
        );
        expect(ctx.reserveStock).toHaveBeenCalled();
      },
    );

    it('throws 409 when a previous order was already paid and stops', async () => {
      const ctx = build();
      ctx.findMany.mockResolvedValue([{ id: 'old1' }, { id: 'old2' }]);
      ctx.cancelPending.mockResolvedValue(ALREADY_PAID);
      await expectConflict(
        ctx.service.create(meta),
        'Tu pedido anterior ya fue pagado. Revisá tus pedidos.',
      );
      expect(ctx.cancelPending).toHaveBeenCalledTimes(1);
      expect(ctx.getCart).not.toHaveBeenCalled();
      expect(ctx.reserveStock).not.toHaveBeenCalled();
    });
  });

  describe('cart validation', () => {
    it('rejects an empty cart', async () => {
      const ctx = build();
      ctx.getCart.mockResolvedValue(cartOf([]));
      await expectConflict(ctx.service.create(meta), 'El carrito está vacío.');
      expect(ctx.reserveStock).not.toHaveBeenCalled();
    });

    it('rejects a cart with unavailable items', async () => {
      const ctx = build();
      ctx.getCart.mockResolvedValue(cartOf([item()], true));
      await expectConflict(
        ctx.service.create(meta),
        'Hay productos no disponibles en el carrito. Revisalo antes de comprar.',
      );
      expect(ctx.reserveStock).not.toHaveBeenCalled();
    });
  });

  it('propagates the reserve stock error unchanged and creates nothing', async () => {
    const ctx = build();
    const error = remoteError(409, 'Sin stock');
    ctx.reserveStock.mockRejectedValue(error);
    await expect(ctx.service.create(meta)).rejects.toBe(error);
    expect(ctx.create).not.toHaveBeenCalled();
    expect(ctx.releaseStock).not.toHaveBeenCalled();
  });

  describe('database failure', () => {
    it('releases the stock and rethrows', async () => {
      const ctx = build();
      const error = new Error('db down');
      ctx.create.mockRejectedValue(error);
      await expect(ctx.service.create(meta)).rejects.toBe(error);
      const orderId = (ctx.reserveStock.mock.calls[0] as [{ orderId: string }])[0].orderId;
      expect(ctx.releaseStock).toHaveBeenCalledWith({ orderId }, meta);
      expect(ctx.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('logs when the release also fails and still rethrows the original error', async () => {
      const ctx = build();
      const error = new Error('db down');
      ctx.create.mockRejectedValue(error);
      ctx.releaseStock.mockRejectedValue(new Error('catalog down'));
      await expect(ctx.service.create(meta)).rejects.toBe(error);
      expect(ctx.logger.error).toHaveBeenCalled();
    });
  });

  describe('payment failure', () => {
    it('cancels the order as PAYMENT_FAILED and rethrows the original error', async () => {
      const ctx = build();
      const error = remoteError(503, 'Payment down');
      ctx.createCheckoutSession.mockRejectedValue(error);
      await expect(ctx.service.create(meta)).rejects.toBe(error);
      const orderId = (ctx.reserveStock.mock.calls[0] as [{ orderId: string }])[0].orderId;
      expect(ctx.cancel).toHaveBeenCalledWith(orderId, OrderCancelReason.PAYMENT_FAILED, 'corr-1');
      expect(ctx.update).not.toHaveBeenCalled();
      expect(ctx.publish).not.toHaveBeenCalled();
    });

    it('logs when the cancellation also fails and still rethrows the original error', async () => {
      const ctx = build();
      const error = remoteError(503, 'Payment down');
      ctx.createCheckoutSession.mockRejectedValue(error);
      ctx.cancel.mockRejectedValue(new Error('release failed'));
      await expect(ctx.service.create(meta)).rejects.toBe(error);
      expect(ctx.logger.error).toHaveBeenCalled();
    });
  });

  it('does not fail when publishing the event fails', async () => {
    const ctx = build();
    ctx.publish.mockRejectedValue(new Error('rabbit down'));
    await expect(ctx.service.create(meta)).resolves.toMatchObject({ checkoutUrl: session.checkoutUrl });
    expect(ctx.logger.warn).toHaveBeenCalled();
  });
});

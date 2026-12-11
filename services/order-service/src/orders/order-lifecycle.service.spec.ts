import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import { OrderCancelReason, Role } from '@visto/contracts';
import { buildRpcErrorBody } from '@visto/nest-common';
import type { PinoLogger } from 'nestjs-pino';
import type { CartClient } from '../clients/cart-client.service.js';
import type { CatalogClient } from '../clients/catalog-client.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { LifecycleOutcome, OrderLifecycleService } from './order-lifecycle.service.js';

const ORDER_ID = 'o1';
const CORRELATION_ID = 'corr-1';
const meta = { correlationId: CORRELATION_ID, userId: 'u1', role: Role.CUSTOMER };
const anyDate = expect.any(Date) as Date;

function build() {
  const updateMany = jest.fn<(args: unknown) => Promise<{ count: number }>>();
  const findUnique = jest.fn<(args: unknown) => Promise<unknown>>();
  const findMany = jest.fn<(args: unknown) => Promise<unknown[]>>();
  const confirmStock = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const releaseStock = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const clearCart = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const logger = { setContext: jest.fn(), error: jest.fn(), warn: jest.fn() };
  const service = new OrderLifecycleService(
    { order: { updateMany, findUnique, findMany } } as unknown as PrismaService,
    { confirmStock, releaseStock } as unknown as CatalogClient,
    { clearCart } as unknown as CartClient,
    logger as unknown as PinoLogger,
  );
  return { service, updateMany, findUnique, findMany, confirmStock, releaseStock, clearCart, logger };
}

function order(status: string, sideEffectsSettledAt: Date | null = null) {
  return { userId: 'u1', status, sideEffectsSettledAt };
}

const settleCall = {
  where: { id: ORDER_ID, sideEffectsSettledAt: null },
  data: { sideEffectsSettledAt: anyDate },
};

function remoteError(statusCode: number): RpcException {
  return new RpcException(buildRpcErrorBody(statusCode, 'remote'));
}

describe('OrderLifecycleService', () => {
  describe('markPaid', () => {
    it('transitions, confirms stock, clears the cart and settles', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue({ userId: 'u1' });
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.TRANSITIONED,
      );
      expect(ctx.updateMany).toHaveBeenNthCalledWith(1, {
        where: { id: ORDER_ID, status: 'PENDING_PAYMENT' },
        data: { status: 'PAID', paidAt: anyDate },
      });
      expect(ctx.confirmStock).toHaveBeenCalledWith({ orderId: ORDER_ID }, meta);
      expect(ctx.clearCart).toHaveBeenCalledWith(meta);
      expect(ctx.updateMany).toHaveBeenNthCalledWith(2, settleCall);
    });

    it('settles even when clearing the cart fails, logging a warning', async () => {
      const ctx = build();
      const failure = new Error('cart down');
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue({ userId: 'u1' });
      ctx.clearCart.mockRejectedValue(failure);
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.TRANSITIONED,
      );
      expect(ctx.logger.warn).toHaveBeenCalledWith(
        { err: failure, orderId: ORDER_ID, correlationId: CORRELATION_ID },
        expect.any(String),
      );
      expect(ctx.updateMany).toHaveBeenNthCalledWith(2, settleCall);
    });

    it('propagates a confirm failure, skips the cart and stays unsettled', async () => {
      const ctx = build();
      const failure = new Error('catalog down');
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue({ userId: 'u1' });
      ctx.confirmStock.mockRejectedValue(failure);
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).rejects.toBe(failure);
      expect(ctx.logger.error).toHaveBeenCalledWith(
        { err: failure, orderId: ORDER_ID, correlationId: CORRELATION_ID },
        expect.stringContaining('confirm stock'),
      );
      expect(ctx.clearCart).not.toHaveBeenCalled();
      expect(ctx.updateMany).toHaveBeenCalledTimes(1);
    });

    it.each(['PAID', 'SHIPPED'])(
      'is ALREADY_APPLIED when %s and settled, with no side effects',
      async (status) => {
        const ctx = build();
        ctx.updateMany.mockResolvedValue({ count: 0 });
        ctx.findUnique.mockResolvedValue(order(status, new Date()));
        await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
          LifecycleOutcome.ALREADY_APPLIED,
        );
        expect(ctx.confirmStock).not.toHaveBeenCalled();
        expect(ctx.clearCart).not.toHaveBeenCalled();
      },
    );

    it('heals an unsettled order on ALREADY_APPLIED without clearing the cart', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(order('PAID'));
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.ALREADY_APPLIED,
      );
      expect(ctx.confirmStock).toHaveBeenCalledWith({ orderId: ORDER_ID }, meta);
      expect(ctx.clearCart).not.toHaveBeenCalled();
      expect(ctx.updateMany).toHaveBeenLastCalledWith(settleCall);
    });

    it('logs an error and ignores a payment for a cancelled order', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(order('CANCELLED'));
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.IGNORED,
      );
      expect(ctx.logger.error).toHaveBeenCalledWith(
        { orderId: ORDER_ID },
        'payment received for cancelled order',
      );
      expect(ctx.confirmStock).not.toHaveBeenCalled();
    });

    it('returns NOT_FOUND when the order does not exist', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(null);
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.NOT_FOUND,
      );
    });

    it('returns NOT_FOUND when the order disappears after the update', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue(null);
      await expect(ctx.service.markPaid(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.NOT_FOUND,
      );
      expect(ctx.confirmStock).not.toHaveBeenCalled();
    });

    it('lets only one of two concurrent callers apply the cart side effect', async () => {
      const ctx = build();
      ctx.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue({ ...order('PAID', new Date()) });
      const outcomes = await Promise.all([
        ctx.service.markPaid(ORDER_ID, CORRELATION_ID),
        ctx.service.markPaid(ORDER_ID, CORRELATION_ID),
      ]);
      expect(outcomes).toEqual([LifecycleOutcome.TRANSITIONED, LifecycleOutcome.ALREADY_APPLIED]);
      expect(ctx.clearCart).toHaveBeenCalledTimes(1);
    });
  });

  describe('cancel', () => {
    it('transitions with reason, releases stock and settles', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue({ userId: 'u1' });
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.EXPIRED, CORRELATION_ID),
      ).resolves.toBe(LifecycleOutcome.TRANSITIONED);
      expect(ctx.updateMany).toHaveBeenNthCalledWith(1, {
        where: { id: ORDER_ID, status: 'PENDING_PAYMENT' },
        data: { status: 'CANCELLED', cancelledAt: anyDate, cancelReason: 'EXPIRED' },
      });
      expect(ctx.releaseStock).toHaveBeenCalledWith({ orderId: ORDER_ID }, meta);
      expect(ctx.updateMany).toHaveBeenNthCalledWith(2, settleCall);
    });

    it('heals an unsettled cancelled order on ALREADY_APPLIED', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(order('CANCELLED'));
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.ADMIN, CORRELATION_ID),
      ).resolves.toBe(LifecycleOutcome.ALREADY_APPLIED);
      expect(ctx.releaseStock).toHaveBeenCalledTimes(1);
      expect(ctx.updateMany).toHaveBeenLastCalledWith(settleCall);
    });

    it('does nothing more on ALREADY_APPLIED when settled', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(order('CANCELLED', new Date()));
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.ADMIN, CORRELATION_ID),
      ).resolves.toBe(LifecycleOutcome.ALREADY_APPLIED);
      expect(ctx.releaseStock).not.toHaveBeenCalled();
    });

    it.each(['PAID', 'SHIPPED'])('is IGNORED without release when %s', async (status) => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(order(status));
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.PAYMENT_FAILED, CORRELATION_ID),
      ).resolves.toBe(LifecycleOutcome.IGNORED);
      expect(ctx.releaseStock).not.toHaveBeenCalled();
    });

    it('returns NOT_FOUND when the order does not exist', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(null);
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.ADMIN, CORRELATION_ID),
      ).resolves.toBe(LifecycleOutcome.NOT_FOUND);
    });

    it('returns NOT_FOUND when the order disappears after the update', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue(null);
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.ADMIN, CORRELATION_ID),
      ).resolves.toBe(LifecycleOutcome.NOT_FOUND);
      expect(ctx.releaseStock).not.toHaveBeenCalled();
    });

    it('propagates a release failure and stays unsettled', async () => {
      const ctx = build();
      const failure = new Error('catalog down');
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.findUnique.mockResolvedValue({ userId: 'u1' });
      ctx.releaseStock.mockRejectedValue(failure);
      await expect(
        ctx.service.cancel(ORDER_ID, OrderCancelReason.EXPIRED, CORRELATION_ID),
      ).rejects.toBe(failure);
      expect(ctx.logger.error).toHaveBeenCalledWith(
        { err: failure, orderId: ORDER_ID, correlationId: CORRELATION_ID },
        expect.stringContaining('release stock'),
      );
      expect(ctx.updateMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('markShipped', () => {
    it('transitions PAID to SHIPPED without touching settlement', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 1 });
      await expect(ctx.service.markShipped(ORDER_ID)).resolves.toBe(LifecycleOutcome.TRANSITIONED);
      expect(ctx.updateMany).toHaveBeenCalledTimes(1);
      expect(ctx.updateMany).toHaveBeenCalledWith({
        where: { id: ORDER_ID, status: 'PAID' },
        data: { status: 'SHIPPED', shippedAt: anyDate },
      });
    });

    it('is ALREADY_APPLIED when already shipped', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue({ status: 'SHIPPED' });
      await expect(ctx.service.markShipped(ORDER_ID)).resolves.toBe(
        LifecycleOutcome.ALREADY_APPLIED,
      );
    });

    it.each(['PENDING_PAYMENT', 'CANCELLED'])('is IGNORED when %s', async (status) => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue({ status });
      await expect(ctx.service.markShipped(ORDER_ID)).resolves.toBe(LifecycleOutcome.IGNORED);
    });

    it('returns NOT_FOUND when the order does not exist', async () => {
      const ctx = build();
      ctx.updateMany.mockResolvedValue({ count: 0 });
      ctx.findUnique.mockResolvedValue(null);
      await expect(ctx.service.markShipped(ORDER_ID)).resolves.toBe(LifecycleOutcome.NOT_FOUND);
    });
  });

  describe('settle', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it.each(['PAID', 'SHIPPED'])('confirms stock only and settles a %s order', async (status) => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue(order(status));
      ctx.updateMany.mockResolvedValue({ count: 1 });
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.SETTLED,
      );
      expect(ctx.confirmStock).toHaveBeenCalledWith({ orderId: ORDER_ID }, meta);
      expect(ctx.clearCart).not.toHaveBeenCalled();
      expect(ctx.updateMany).toHaveBeenCalledWith(settleCall);
    });

    it('releases stock and settles a cancelled order', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue(order('CANCELLED'));
      ctx.updateMany.mockResolvedValue({ count: 1 });
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.SETTLED,
      );
      expect(ctx.releaseStock).toHaveBeenCalledWith({ orderId: ORDER_ID }, meta);
      expect(ctx.confirmStock).not.toHaveBeenCalled();
    });

    it('is a no-op for an already settled order', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue(order('PAID', new Date()));
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.ALREADY_APPLIED,
      );
      expect(ctx.confirmStock).not.toHaveBeenCalled();
      expect(ctx.updateMany).not.toHaveBeenCalled();
    });

    it('is a no-op for a pending payment order', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue(order('PENDING_PAYMENT'));
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.IGNORED,
      );
      expect(ctx.confirmStock).not.toHaveBeenCalled();
    });

    it('returns NOT_FOUND when the order does not exist', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue(null);
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.NOT_FOUND,
      );
    });

    it.each([409, 404])('logs an error and settles anyway on a remote %i', async (statusCode) => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue(order('PAID'));
      ctx.updateMany.mockResolvedValue({ count: 1 });
      ctx.confirmStock.mockRejectedValue(remoteError(statusCode));
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).resolves.toBe(
        LifecycleOutcome.SETTLED,
      );
      expect(ctx.logger.error).toHaveBeenCalledWith(
        { orderId: ORDER_ID, correlationId: CORRELATION_ID, statusCode },
        expect.any(String),
      );
      expect(ctx.updateMany).toHaveBeenCalledWith(settleCall);
    });

    it('rethrows a 503 and stays unsettled', async () => {
      const ctx = build();
      const failure = remoteError(503);
      ctx.findUnique.mockResolvedValue(order('CANCELLED'));
      ctx.releaseStock.mockRejectedValue(failure);
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).rejects.toBe(failure);
      expect(ctx.updateMany).not.toHaveBeenCalled();
    });

    it('rethrows non-RPC errors and stays unsettled', async () => {
      const ctx = build();
      const failure = new Error('boom');
      ctx.findUnique.mockResolvedValue(order('PAID'));
      ctx.confirmStock.mockRejectedValue(failure);
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).rejects.toBe(failure);
      expect(ctx.updateMany).not.toHaveBeenCalled();
    });

    it('rethrows an RPC exception with a non-standard body', async () => {
      const ctx = build();
      const failure = new RpcException('plain');
      ctx.findUnique.mockResolvedValue(order('PAID'));
      ctx.confirmStock.mockRejectedValue(failure);
      await expect(ctx.service.settle(ORDER_ID, CORRELATION_ID)).rejects.toBe(failure);
    });
  });

  describe('findUnsettledOrderIds', () => {
    it('queries settleable unsettled orders older than the cutoff, oldest first', async () => {
      const ctx = build();
      const olderThan = new Date('2026-01-01T00:00:00.000Z');
      ctx.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
      await expect(ctx.service.findUnsettledOrderIds(olderThan, 50)).resolves.toEqual(['a', 'b']);
      expect(ctx.findMany).toHaveBeenCalledWith({
        where: {
          status: { in: ['PAID', 'SHIPPED', 'CANCELLED'] },
          sideEffectsSettledAt: null,
          updatedAt: { lt: olderThan },
        },
        orderBy: { updatedAt: 'asc' },
        take: 50,
        select: { id: true },
      });
    });
  });
});

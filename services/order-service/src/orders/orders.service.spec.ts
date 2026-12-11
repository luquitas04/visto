import { jest } from '@jest/globals';
import { OrderCancelReason, OrderStatus, Role } from '@visto/contracts';
import type { PrismaService } from '../prisma/prisma.service.js';
import { LifecycleOutcome, type OrderLifecycleService } from './order-lifecycle.service.js';
import { OrdersService } from './orders.service.js';
import { ALREADY_PAID, type PendingOrderCanceller } from './pending-order-canceller.service.js';

const ORDER_ID = '0b7d3c0e-5a1f-4c1e-9f0e-6f6a2a3c4d5e';
const customer = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const admin = { correlationId: 'corr-1', userId: 'a1', role: Role.ADMIN };
const createdAt = new Date('2030-01-01T00:00:00.000Z');

function summaryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    userId: 'u1',
    status: 'PAID',
    total: 3000,
    itemCount: 3,
    createdAt,
    items: [{ imageUrl: 'https://img/1.png' }],
    ...overrides,
  };
}

function viewRow(status: string) {
  return {
    ...summaryRow({ status }),
    cancelReason: null,
    expiresAt: createdAt,
    paidAt: null,
    cancelledAt: null,
    shippedAt: null,
    updatedAt: createdAt,
    items: [],
  };
}

function build() {
  const findMany = jest.fn<(args: unknown) => Promise<unknown[]>>(() => Promise.resolve([]));
  const count = jest.fn<(args: unknown) => Promise<number>>(() => Promise.resolve(0));
  const findFirst = jest.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve(null));
  const findUnique = jest.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve(null));
  const $transaction = jest.fn((queries: Promise<unknown>[]) => Promise.all(queries));
  const markShipped = jest.fn<(...args: unknown[]) => Promise<LifecycleOutcome>>(() =>
    Promise.resolve(LifecycleOutcome.TRANSITIONED),
  );
  const cancelPending = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve(LifecycleOutcome.TRANSITIONED),
  );
  const service = new OrdersService(
    { order: { findMany, count, findFirst, findUnique }, $transaction } as unknown as PrismaService,
    { markShipped } as unknown as OrderLifecycleService,
    { cancelPending } as unknown as PendingOrderCanceller,
  );
  return { service, findMany, count, findFirst, findUnique, markShipped, cancelPending };
}

describe('OrdersService', () => {
  describe('listMine', () => {
    it('requires a user id', async () => {
      await expect(
        build().service.listMine({ correlationId: 'c' }, { page: 1, pageSize: 10 }),
      ).rejects.toMatchObject({ error: { statusCode: 401 } });
    });

    it('lists only the orders of the user, newest first, with pagination meta', async () => {
      const ctx = build();
      ctx.findMany.mockResolvedValue([summaryRow()]);
      ctx.count.mockResolvedValue(25);
      const result = await ctx.service.listMine(customer, { page: 3, pageSize: 10 });
      expect(ctx.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1' },
          orderBy: { createdAt: 'desc' },
          skip: 20,
          take: 10,
        }),
      );
      expect(ctx.count).toHaveBeenCalledWith({ where: { userId: 'u1' } });
      expect(result.meta).toEqual({ page: 3, pageSize: 10, total: 25 });
      expect(result.data).toEqual([
        {
          id: ORDER_ID,
          status: OrderStatus.PAID,
          total: 3000,
          itemCount: 3,
          thumbnailUrl: 'https://img/1.png',
          createdAt: createdAt.toISOString(),
        },
      ]);
    });
  });

  describe('getMine', () => {
    it('returns the order when it belongs to the user', async () => {
      const ctx = build();
      ctx.findFirst.mockResolvedValue(viewRow('PAID'));
      const view = await ctx.service.getMine(customer, { id: ORDER_ID });
      expect(ctx.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ORDER_ID, userId: 'u1' } }),
      );
      expect(view.id).toBe(ORDER_ID);
    });

    it('answers 404 for an order of another user', async () => {
      await expect(build().service.getMine(customer, { id: ORDER_ID })).rejects.toMatchObject({
        error: { statusCode: 404, message: 'Pedido no encontrado.' },
      });
    });

    it('answers 404 for an invalid uuid without querying', async () => {
      const ctx = build();
      await expect(ctx.service.getMine(customer, { id: 'nope' })).rejects.toMatchObject({
        error: { statusCode: 404, message: 'Pedido no encontrado.' },
      });
      expect(ctx.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('listAll', () => {
    it('rejects customers', async () => {
      await expect(
        build().service.listAll(customer, { page: 1, pageSize: 10 }),
      ).rejects.toMatchObject({ error: { statusCode: 403 } });
    });

    it('lists everything without filters and includes the user id', async () => {
      const ctx = build();
      ctx.findMany.mockResolvedValue([summaryRow()]);
      ctx.count.mockResolvedValue(1);
      const result = await ctx.service.listAll(admin, { page: 1, pageSize: 10 });
      expect(ctx.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {}, orderBy: { createdAt: 'desc' }, skip: 0, take: 10 }),
      );
      expect(result.data[0]?.userId).toBe('u1');
      expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 1 });
    });

    it('applies the status and user filters', async () => {
      const ctx = build();
      await ctx.service.listAll(admin, {
        page: 1,
        pageSize: 10,
        status: OrderStatus.SHIPPED,
        userId: 'u9',
      });
      const where = { status: 'SHIPPED', userId: 'u9' };
      expect(ctx.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
      expect(ctx.count).toHaveBeenCalledWith({ where });
    });
  });

  describe('updateStatus', () => {
    function withCurrent(status: string, after: string) {
      const ctx = build();
      ctx.findUnique.mockResolvedValueOnce({ status }).mockResolvedValueOnce(viewRow(after));
      return ctx;
    }

    it('rejects customers', async () => {
      await expect(
        build().service.updateStatus(customer, { id: ORDER_ID, status: OrderStatus.SHIPPED }),
      ).rejects.toMatchObject({ error: { statusCode: 403 } });
    });

    it('answers 404 for a missing order', async () => {
      await expect(
        build().service.updateStatus(admin, { id: ORDER_ID, status: OrderStatus.SHIPPED }),
      ).rejects.toMatchObject({ error: { statusCode: 404, message: 'Pedido no encontrado.' } });
    });

    it('answers 404 for an invalid uuid', async () => {
      const ctx = build();
      await expect(
        ctx.service.updateStatus(admin, { id: 'nope', status: OrderStatus.SHIPPED }),
      ).rejects.toMatchObject({ error: { statusCode: 404 } });
      expect(ctx.findUnique).not.toHaveBeenCalled();
    });

    it('ships a paid order', async () => {
      const ctx = withCurrent('PAID', 'SHIPPED');
      const view = await ctx.service.updateStatus(admin, {
        id: ORDER_ID,
        status: OrderStatus.SHIPPED,
      });
      expect(ctx.markShipped).toHaveBeenCalledWith(ORDER_ID);
      expect(view.status).toBe(OrderStatus.SHIPPED);
    });

    it('cancels a pending order with reason ADMIN', async () => {
      const ctx = withCurrent('PENDING_PAYMENT', 'CANCELLED');
      const view = await ctx.service.updateStatus(admin, {
        id: ORDER_ID,
        status: OrderStatus.CANCELLED,
      });
      expect(ctx.cancelPending).toHaveBeenCalledWith(ORDER_ID, OrderCancelReason.ADMIN, admin);
      expect(view.status).toBe(OrderStatus.CANCELLED);
    });

    it('accepts an already applied outcome', async () => {
      const ctx = withCurrent('PAID', 'SHIPPED');
      ctx.markShipped.mockResolvedValue(LifecycleOutcome.ALREADY_APPLIED);
      await expect(
        ctx.service.updateStatus(admin, { id: ORDER_ID, status: OrderStatus.SHIPPED }),
      ).resolves.toMatchObject({ status: OrderStatus.SHIPPED });
    });

    it.each([
      ['PENDING_PAYMENT', OrderStatus.SHIPPED],
      ['PAID', OrderStatus.CANCELLED],
      ['CANCELLED', OrderStatus.SHIPPED],
      ['SHIPPED', OrderStatus.CANCELLED],
    ] as const)('rejects the transition %s -> %s with 409', async (from, to) => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue({ status: from });
      await expect(ctx.service.updateStatus(admin, { id: ORDER_ID, status: to })).rejects.toMatchObject({
        error: { statusCode: 409, message: `No se puede pasar el pedido de ${from} a ${to}.` },
      });
      expect(ctx.markShipped).not.toHaveBeenCalled();
      expect(ctx.cancelPending).not.toHaveBeenCalled();
    });

    it('answers 409 when cancelling an order that turned out to be paid', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue({ status: 'PENDING_PAYMENT' });
      ctx.cancelPending.mockResolvedValue(ALREADY_PAID);
      await expect(
        ctx.service.updateStatus(admin, { id: ORDER_ID, status: OrderStatus.CANCELLED }),
      ).rejects.toMatchObject({
        error: { statusCode: 409, message: 'El pedido ya fue pagado y no se puede cancelar.' },
      });
    });

    it('answers 409 with the transition message when the shipment loses a race', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue({ status: 'PAID' });
      ctx.markShipped.mockResolvedValue(LifecycleOutcome.IGNORED);
      await expect(
        ctx.service.updateStatus(admin, { id: ORDER_ID, status: OrderStatus.SHIPPED }),
      ).rejects.toMatchObject({
        error: { statusCode: 409, message: 'No se puede pasar el pedido de PAID a SHIPPED.' },
      });
    });

    it('answers 409 with the transition message when the cancellation loses a race', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue({ status: 'PENDING_PAYMENT' });
      ctx.cancelPending.mockResolvedValue(LifecycleOutcome.IGNORED);
      await expect(
        ctx.service.updateStatus(admin, { id: ORDER_ID, status: OrderStatus.CANCELLED }),
      ).rejects.toMatchObject({
        error: {
          statusCode: 409,
          message: 'No se puede pasar el pedido de PENDING_PAYMENT a CANCELLED.',
        },
      });
    });

    it('answers 409 when the lifecycle reports the order as missing', async () => {
      const ctx = build();
      ctx.findUnique.mockResolvedValue({ status: 'PAID' });
      ctx.markShipped.mockResolvedValue(LifecycleOutcome.NOT_FOUND);
      await expect(
        ctx.service.updateStatus(admin, { id: ORDER_ID, status: OrderStatus.SHIPPED }),
      ).rejects.toMatchObject({ error: { statusCode: 409 } });
    });
  });
});

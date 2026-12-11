import { jest } from '@jest/globals';
import { ExpireCheckoutSessionOutcome, ORDER_RULES, OrderCancelReason } from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import type { PaymentClient } from '../clients/payment-client.service.js';
import type { OrderLifecycleService } from '../orders/order-lifecycle.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ExpirationService } from './expiration.service.js';

const now = new Date('2026-06-01T12:00:00.000Z');
const anyString = expect.any(String) as string;

function build(staleIds: string[] = [], unsettledIds: string[] = []) {
  const findMany = jest.fn<(args: unknown) => Promise<{ id: string }[]>>(() =>
    Promise.resolve(staleIds.map((id) => ({ id }))),
  );
  const expireCheckoutSession = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve({ outcome: ExpireCheckoutSessionOutcome.EXPIRED }),
  );
  const markPaid = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const cancel = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const settle = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const findUnsettledOrderIds = jest.fn<(...args: unknown[]) => Promise<string[]>>(() =>
    Promise.resolve(unsettledIds),
  );
  const logger = { setContext: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() };
  const service = new ExpirationService(
    { order: { findMany } } as unknown as PrismaService,
    { expireCheckoutSession } as unknown as PaymentClient,
    { markPaid, cancel, settle, findUnsettledOrderIds } as unknown as OrderLifecycleService,
    logger as unknown as PinoLogger,
  );
  return {
    service,
    findMany,
    expireCheckoutSession,
    markPaid,
    cancel,
    settle,
    findUnsettledOrderIds,
    logger,
  };
}

describe('ExpirationService', () => {
  it('queries the oldest expired pending orders with the batch size', async () => {
    const ctx = build();
    await ctx.service.runOnce(now);
    expect(ctx.findMany).toHaveBeenCalledWith({
      where: { status: 'PENDING_PAYMENT', expiresAt: { lt: now } },
      orderBy: { expiresAt: 'asc' },
      take: ORDER_RULES.EXPIRATION_BATCH_SIZE,
      select: { id: true },
    });
  });

  it('cancels as EXPIRED when the session expired or was not found', async () => {
    const ctx = build(['o1', 'o2']);
    ctx.expireCheckoutSession
      .mockResolvedValueOnce({ outcome: ExpireCheckoutSessionOutcome.EXPIRED })
      .mockResolvedValueOnce({ outcome: ExpireCheckoutSessionOutcome.NOT_FOUND });
    const summary = await ctx.service.runOnce(now);
    expect(ctx.cancel).toHaveBeenCalledWith('o1', OrderCancelReason.EXPIRED, anyString);
    expect(ctx.cancel).toHaveBeenCalledWith('o2', OrderCancelReason.EXPIRED, anyString);
    expect(ctx.markPaid).not.toHaveBeenCalled();
    expect(summary?.cancelled).toBe(2);
  });

  it('marks the order as paid when the payment already succeeded', async () => {
    const ctx = build(['o1']);
    ctx.expireCheckoutSession.mockResolvedValue({
      outcome: ExpireCheckoutSessionOutcome.ALREADY_PAID,
    });
    const summary = await ctx.service.runOnce(now);
    expect(ctx.markPaid).toHaveBeenCalledWith('o1', anyString);
    expect(ctx.cancel).not.toHaveBeenCalled();
    expect(summary?.paid).toBe(1);
  });

  it('calls payment with a system meta that has no user', async () => {
    const ctx = build(['o1']);
    await ctx.service.runOnce(now);
    const [payload, meta] = ctx.expireCheckoutSession.mock.calls[0] as [unknown, object];
    expect(payload).toEqual({ orderId: 'o1' });
    expect(meta).toEqual({ correlationId: anyString });
  });

  it('isolates errors per order while expiring', async () => {
    const ctx = build(['o1', 'o2']);
    ctx.expireCheckoutSession.mockRejectedValueOnce(new Error('payment down'));
    const summary = await ctx.service.runOnce(now);
    expect(ctx.cancel).toHaveBeenCalledTimes(1);
    expect(ctx.cancel).toHaveBeenCalledWith('o2', OrderCancelReason.EXPIRED, anyString);
    expect(ctx.logger.error).toHaveBeenCalledTimes(1);
    expect(summary?.expirationFailures).toBe(1);
  });

  it('reconciles unsettled orders older than one minute', async () => {
    const ctx = build([], ['o1', 'o2']);
    const summary = await ctx.service.runOnce(now);
    expect(ctx.findUnsettledOrderIds).toHaveBeenCalledWith(
      new Date(now.getTime() - 60_000),
      ORDER_RULES.EXPIRATION_BATCH_SIZE,
    );
    expect(ctx.settle).toHaveBeenCalledWith('o1', anyString);
    expect(ctx.settle).toHaveBeenCalledWith('o2', anyString);
    expect(summary?.settled).toBe(2);
  });

  it('isolates errors per order while reconciling', async () => {
    const ctx = build([], ['o1', 'o2']);
    ctx.settle.mockRejectedValueOnce(new Error('catalog down'));
    const summary = await ctx.service.runOnce(now);
    expect(ctx.settle).toHaveBeenCalledTimes(2);
    expect(summary).toMatchObject({ settled: 1, settleFailures: 1 });
  });

  it('logs a summary with the counts', async () => {
    const ctx = build(['o1'], ['o2']);
    await ctx.service.runOnce(now);
    expect(ctx.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: anyString,
        expiredChecked: 1,
        cancelled: 1,
        settleChecked: 1,
        settled: 1,
      }),
      expect.any(String),
    );
  });

  it('does not start a second run while one is in progress', async () => {
    const ctx = build();
    let release: () => void = () => undefined;
    ctx.findMany.mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve([]))),
    );
    const first = ctx.service.runOnce(now);
    await expect(ctx.service.runOnce(now)).resolves.toBeNull();
    expect(ctx.findMany).toHaveBeenCalledTimes(1);
    release();
    await first;
    await expect(ctx.service.runOnce(now)).resolves.not.toBeNull();
  });

  it('releases the guard when a step throws', async () => {
    const ctx = build();
    ctx.findMany.mockRejectedValueOnce(new Error('db down'));
    await expect(ctx.service.runOnce(now)).rejects.toThrow('db down');
    await expect(ctx.service.runOnce(now)).resolves.not.toBeNull();
  });

  it('runs once from the scheduled handler', async () => {
    const ctx = build();
    await ctx.service.handleInterval();
    expect(ctx.findMany).toHaveBeenCalledTimes(1);
  });

  it('logs instead of throwing when the scheduled run fails', async () => {
    const ctx = build();
    ctx.findMany.mockRejectedValueOnce(new Error('db down'));
    await expect(ctx.service.handleInterval()).resolves.toBeUndefined();
    expect(ctx.logger.error).toHaveBeenCalled();
  });
});

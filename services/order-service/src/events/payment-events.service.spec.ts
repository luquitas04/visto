import { jest } from '@jest/globals';
import {
  EVENTS,
  OrderCancelReason,
  PaymentFailureReason,
  type EventMessage,
  type PaymentFailedData,
  type PaymentSucceededData,
} from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { LifecycleOutcome, type OrderLifecycleService } from '../orders/order-lifecycle.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PaymentEventsService } from './payment-events.service.js';

const succeeded: EventMessage<PaymentSucceededData> = {
  eventId: 'e1',
  occurredAt: '2026-01-01T00:00:00.000Z',
  correlationId: 'corr-1',
  data: { orderId: 'o1', paymentId: 'p1', amount: 1000 },
};
const failed: EventMessage<PaymentFailedData> = {
  eventId: 'e2',
  occurredAt: '2026-01-01T00:00:00.000Z',
  correlationId: 'corr-2',
  data: { orderId: 'o2', paymentId: 'p2', reason: PaymentFailureReason.FAILED },
};

function build() {
  const order: string[] = [];
  const findUnique = jest.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve(null));
  const create = jest.fn<(args: unknown) => Promise<unknown>>(() => {
    order.push('record');
    return Promise.resolve({});
  });
  const markPaid = jest.fn<(...args: unknown[]) => Promise<LifecycleOutcome>>(() => {
    order.push('lifecycle');
    return Promise.resolve(LifecycleOutcome.TRANSITIONED);
  });
  const cancel = jest.fn<(...args: unknown[]) => Promise<LifecycleOutcome>>(() => {
    order.push('lifecycle');
    return Promise.resolve(LifecycleOutcome.TRANSITIONED);
  });
  const logger = { setContext: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const service = new PaymentEventsService(
    { processedEvent: { findUnique, create } } as unknown as PrismaService,
    { markPaid, cancel } as unknown as OrderLifecycleService,
    logger as unknown as PinoLogger,
  );
  return { service, findUnique, create, markPaid, cancel, logger, order };
}

describe('PaymentEventsService', () => {
  it('marks the order as paid and records the event after the lifecycle call', async () => {
    const ctx = build();
    await ctx.service.handlePaymentSucceeded(succeeded);
    expect(ctx.markPaid).toHaveBeenCalledWith('o1', 'corr-1');
    expect(ctx.create).toHaveBeenCalledWith({
      data: { eventId: 'e1', eventName: EVENTS.PAYMENT_SUCCEEDED },
    });
    expect(ctx.order).toEqual(['lifecycle', 'record']);
  });

  it('cancels the order with PAYMENT_FAILED and records the event', async () => {
    const ctx = build();
    await ctx.service.handlePaymentFailed(failed);
    expect(ctx.cancel).toHaveBeenCalledWith('o2', OrderCancelReason.PAYMENT_FAILED, 'corr-2');
    expect(ctx.create).toHaveBeenCalledWith({
      data: { eventId: 'e2', eventName: EVENTS.PAYMENT_FAILED },
    });
  });

  it('skips events that were already processed', async () => {
    const ctx = build();
    ctx.findUnique.mockResolvedValue({ eventId: 'e1' });
    await ctx.service.handlePaymentSucceeded(succeeded);
    expect(ctx.markPaid).not.toHaveBeenCalled();
    expect(ctx.create).not.toHaveBeenCalled();
    expect(ctx.logger.debug).toHaveBeenCalled();
  });

  it('treats a unique constraint race on record as already processed', async () => {
    const ctx = build();
    ctx.create.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(ctx.service.handlePaymentSucceeded(succeeded)).resolves.toBeUndefined();
  });

  it('rethrows other errors when recording', async () => {
    const ctx = build();
    ctx.create.mockRejectedValue(new Error('db down'));
    await expect(ctx.service.handlePaymentSucceeded(succeeded)).rejects.toThrow('db down');
  });

  it('logs, rethrows and does not record when the lifecycle fails', async () => {
    const ctx = build();
    ctx.markPaid.mockRejectedValue(new Error('catalog down'));
    await expect(ctx.service.handlePaymentSucceeded(succeeded)).rejects.toThrow('catalog down');
    expect(ctx.create).not.toHaveBeenCalled();
    expect(ctx.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1', orderId: 'o1' }),
      expect.any(String),
    );
  });

  it('warns but records the event when the order is not found', async () => {
    const ctx = build();
    ctx.cancel.mockResolvedValue(LifecycleOutcome.NOT_FOUND);
    await ctx.service.handlePaymentFailed(failed);
    expect(ctx.logger.warn).toHaveBeenCalled();
    expect(ctx.create).toHaveBeenCalled();
  });
});

import { jest } from '@jest/globals';
import { PaymentFailureReason } from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { PaymentEventsController } from './payment-events.controller.js';
import type { PaymentEventsService } from './payment-events.service.js';

const base = { eventId: 'e1', occurredAt: '2026-01-01T00:00:00.000Z', correlationId: 'c1' };

function build() {
  const handlePaymentSucceeded = jest.fn<(...args: unknown[]) => Promise<void>>();
  const handlePaymentFailed = jest.fn<(...args: unknown[]) => Promise<void>>();
  const logger = { setContext: jest.fn(), warn: jest.fn() };
  const controller = new PaymentEventsController(
    { handlePaymentSucceeded, handlePaymentFailed } as unknown as PaymentEventsService,
    logger as unknown as PinoLogger,
  );
  return { controller, handlePaymentSucceeded, handlePaymentFailed, logger };
}

describe('PaymentEventsController', () => {
  it('delegates a valid payment.succeeded event', async () => {
    const ctx = build();
    const message = { ...base, data: { orderId: 'o1', paymentId: 'p1', amount: 10 } };
    await ctx.controller.onPaymentSucceeded(message);
    expect(ctx.handlePaymentSucceeded).toHaveBeenCalledWith(message);
  });

  it('delegates a valid payment.failed event', async () => {
    const ctx = build();
    const message = {
      ...base,
      data: { orderId: 'o1', paymentId: 'p1', reason: PaymentFailureReason.EXPIRED },
    };
    await ctx.controller.onPaymentFailed(message);
    expect(ctx.handlePaymentFailed).toHaveBeenCalledWith(message);
  });

  it.each([
    ['not an object', 'nope'],
    ['missing envelope', { data: { orderId: 'o1', paymentId: 'p1', amount: 10 } }],
    ['missing amount', { ...base, data: { orderId: 'o1', paymentId: 'p1' } }],
    ['null data', { ...base, data: null }],
  ])('ignores an invalid payment.succeeded event: %s', async (_name, message) => {
    const ctx = build();
    await ctx.controller.onPaymentSucceeded(message);
    expect(ctx.handlePaymentSucceeded).not.toHaveBeenCalled();
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('ignores a payment.failed event with an unknown reason', async () => {
    const ctx = build();
    await ctx.controller.onPaymentFailed({
      ...base,
      data: { orderId: 'o1', paymentId: 'p1', reason: 'WEIRD' },
    });
    expect(ctx.handlePaymentFailed).not.toHaveBeenCalled();
    expect(ctx.logger.warn).toHaveBeenCalled();
  });
});

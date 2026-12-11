import { jest } from '@jest/globals';
import { ExpireCheckoutSessionOutcome, OrderCancelReason, Role } from '@visto/contracts';
import type { PaymentClient } from '../clients/payment-client.service.js';
import { LifecycleOutcome, type OrderLifecycleService } from './order-lifecycle.service.js';
import { ALREADY_PAID, PendingOrderCanceller } from './pending-order-canceller.service.js';

const meta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };

function build(outcome: ExpireCheckoutSessionOutcome) {
  const expireCheckoutSession = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve({ orderId: 'o1', outcome }),
  );
  const markPaid = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve(LifecycleOutcome.TRANSITIONED),
  );
  const cancel = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve(LifecycleOutcome.TRANSITIONED),
  );
  const service = new PendingOrderCanceller(
    { expireCheckoutSession } as unknown as PaymentClient,
    { markPaid, cancel } as unknown as OrderLifecycleService,
  );
  return { service, expireCheckoutSession, markPaid, cancel };
}

describe('PendingOrderCanceller', () => {
  it('marks the order as paid when the session was already paid', async () => {
    const ctx = build(ExpireCheckoutSessionOutcome.ALREADY_PAID);
    await expect(ctx.service.cancelPending('o1', OrderCancelReason.ADMIN, meta)).resolves.toBe(
      ALREADY_PAID,
    );
    expect(ctx.expireCheckoutSession).toHaveBeenCalledWith({ orderId: 'o1' }, meta);
    expect(ctx.markPaid).toHaveBeenCalledWith('o1', 'corr-1');
    expect(ctx.cancel).not.toHaveBeenCalled();
  });

  it.each([ExpireCheckoutSessionOutcome.EXPIRED, ExpireCheckoutSessionOutcome.NOT_FOUND])(
    'cancels the order with the given reason on %s',
    async (outcome) => {
      const ctx = build(outcome);
      await expect(
        ctx.service.cancelPending('o1', OrderCancelReason.REPLACED, meta),
      ).resolves.toBe(LifecycleOutcome.TRANSITIONED);
      expect(ctx.cancel).toHaveBeenCalledWith('o1', OrderCancelReason.REPLACED, 'corr-1');
      expect(ctx.markPaid).not.toHaveBeenCalled();
    },
  );
});

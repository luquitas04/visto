import { jest } from '@jest/globals';
import { ExpireCheckoutSessionOutcome, Role, type MessageMeta } from '@visto/contracts';
import { PaymentController } from './payment.controller.js';
import type { PaymentService } from './payment.service.js';
import type { WebhookService } from './webhook.service.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };

describe('PaymentController', () => {
  it('delegates each pattern to its service', async () => {
    const session = { paymentId: 'p', sessionId: 's', checkoutUrl: 'u', expiresAt: 'e' };
    const expired = { orderId: 'o1', outcome: ExpireCheckoutSessionOutcome.EXPIRED };
    const createCheckoutSession = jest
      .fn<PaymentService['createCheckoutSession']>()
      .mockResolvedValue(session);
    const expireCheckoutSession = jest
      .fn<PaymentService['expireCheckoutSession']>()
      .mockResolvedValue(expired);
    const handleWebhook = jest
      .fn<WebhookService['handleWebhook']>()
      .mockResolvedValue({ received: true, isDuplicate: false });
    const controller = new PaymentController(
      { createCheckoutSession, expireCheckoutSession } as unknown as PaymentService,
      { handleWebhook } as unknown as WebhookService,
    );
    const createData = { orderId: 'o1', items: [], total: 0, expiresAt: 'x' };
    const webhookData = { rawBodyBase64: 'e30=', signature: 'sig' };

    await expect(controller.createCheckoutSession({ meta, data: createData })).resolves.toBe(session);
    await expect(controller.expireCheckoutSession({ meta, data: { orderId: 'o1' } })).resolves.toBe(
      expired,
    );
    await controller.handleWebhook({ meta, data: webhookData });

    expect(createCheckoutSession).toHaveBeenCalledWith(meta, createData);
    expect(expireCheckoutSession).toHaveBeenCalledWith({ orderId: 'o1' });
    expect(handleWebhook).toHaveBeenCalledWith(meta, webhookData);
  });
});

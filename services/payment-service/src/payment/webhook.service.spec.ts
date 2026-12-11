import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import { EVENTS, Role, type MessageMeta } from '@visto/contracts';
import type { EventPublisher } from '@visto/nest-common';
import type { PinoLogger } from 'nestjs-pino';
import Stripe from 'stripe';
import type { Payment } from '../generated/prisma/client.js';
import { StripeGateway } from '../stripe/stripe.gateway.js';
import { WebhookService } from './webhook.service.js';

const WEBHOOK_SECRET = 'whsec_unit_test';
const stripeClient = new Stripe('sk_test_unit');
const meta: MessageMeta = { correlationId: 'corr-1', role: Role.CUSTOMER };

function buildPayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay-1',
    orderId: 'order-1',
    userId: 'user-1',
    stripeSessionId: 'cs_1',
    checkoutUrl: 'https://checkout.stripe.com/cs_1',
    amount: 3000,
    currency: 'ars',
    status: 'PENDING',
    expiresAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function buildWebhook(
  type: string,
  object: Record<string, unknown> = {},
  options: { id?: string; secret?: string } = {},
) {
  const payload = JSON.stringify({
    id: options.id ?? 'evt_1',
    object: 'event',
    type,
    data: {
      object: {
        id: 'cs_1',
        object: 'checkout.session',
        metadata: { orderId: 'order-1' },
        ...object,
      },
    },
  });
  return {
    rawBodyBase64: Buffer.from(payload).toString('base64'),
    signature: stripeClient.webhooks.generateTestHeaderString({
      payload,
      secret: options.secret ?? WEBHOOK_SECRET,
    }),
  };
}

function setup() {
  const payment = {
    findUnique: jest.fn<(args: { where: Record<string, string> }) => Promise<Payment | null>>(),
    update: jest.fn<(args: unknown) => Promise<Payment>>(),
  };
  payment.findUnique.mockResolvedValue(buildPayment());
  payment.update.mockResolvedValue(buildPayment());
  const processedStripeEvent = {
    findUnique: jest.fn<(args: unknown) => Promise<{ id: string } | null>>(),
    create: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  processedStripeEvent.findUnique.mockResolvedValue(null);
  processedStripeEvent.create.mockResolvedValue({});
  const publish = jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({});
  const logger = { setContext: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const gateway = new StripeGateway(
    stripeClient,
    { get: () => WEBHOOK_SECRET } as never,
    logger as unknown as PinoLogger,
  );
  const service = new WebhookService(
    { payment, processedStripeEvent } as never,
    gateway,
    { publish } as unknown as EventPublisher,
    logger as unknown as PinoLogger,
  );
  return { service, payment, processedStripeEvent, publish, logger };
}

async function getRpcError(promise: Promise<unknown>): Promise<unknown> {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(RpcException);
  return (error as RpcException).getError();
}

describe('WebhookService', () => {
  it('rejects an invalid signature with 400 and has no side effects', async () => {
    const { service, processedStripeEvent, publish } = setup();
    const body = buildWebhook(
      'checkout.session.completed',
      { payment_status: 'paid' },
      { secret: 'whsec_wrong' },
    );

    await expect(getRpcError(service.handleWebhook(meta, body))).resolves.toMatchObject({
      statusCode: 400,
      message: 'Firma del webhook inválida.',
    });
    expect(processedStripeEvent.findUnique).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('returns a duplicate without side effects when the event was processed', async () => {
    const { service, processedStripeEvent, payment, publish } = setup();
    processedStripeEvent.findUnique.mockResolvedValue({ id: 'evt_1' });

    await expect(
      service.handleWebhook(
        meta,
        buildWebhook('checkout.session.completed', { payment_status: 'paid' }),
      ),
    ).resolves.toEqual({ received: true, isDuplicate: true });
    expect(payment.update).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(processedStripeEvent.create).not.toHaveBeenCalled();
  });

  it.each([
    ['checkout.session.completed', { payment_status: 'paid' }],
    ['checkout.session.completed', { payment_status: 'no_payment_required' }],
    ['checkout.session.async_payment_succeeded', { payment_status: 'paid' }],
  ])('marks the payment succeeded and publishes on %s %j', async (type, object) => {
    const { service, payment, publish, processedStripeEvent } = setup();

    await expect(service.handleWebhook(meta, buildWebhook(type, object))).resolves.toEqual({
      received: true,
      isDuplicate: false,
    });

    expect(payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'SUCCEEDED' },
    });
    expect(publish).toHaveBeenCalledWith(
      EVENTS.PAYMENT_SUCCEEDED,
      { orderId: 'order-1', paymentId: 'pay-1', amount: 3000 },
      { correlationId: 'corr-1', eventId: 'evt_1' },
    );
    expect(processedStripeEvent.create).toHaveBeenCalledWith({ data: { id: 'evt_1', type } });
  });

  it('publishes without updating when the payment is already succeeded', async () => {
    const { service, payment, publish } = setup();
    payment.findUnique.mockResolvedValue(buildPayment({ status: 'SUCCEEDED' }));

    await service.handleWebhook(
      meta,
      buildWebhook('checkout.session.completed', { payment_status: 'paid' }),
    );

    expect(payment.update).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('warns but still succeeds a payment that was closed before the money arrived', async () => {
    const { service, payment, publish, logger } = setup();
    payment.findUnique.mockResolvedValue(buildPayment({ status: 'EXPIRED' }));

    await service.handleWebhook(
      meta,
      buildWebhook('checkout.session.completed', { payment_status: 'paid' }),
    );

    expect(logger.warn).toHaveBeenCalled();
    expect(payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'SUCCEEDED' },
    });
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('does nothing for an unpaid completed session but records the event', async () => {
    const { service, payment, publish, processedStripeEvent } = setup();

    await service.handleWebhook(
      meta,
      buildWebhook('checkout.session.completed', { payment_status: 'unpaid' }),
    );

    expect(payment.update).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(processedStripeEvent.create).toHaveBeenCalledTimes(1);
  });

  it('marks FAILED and publishes on async payment failure', async () => {
    const { service, payment, publish } = setup();

    await service.handleWebhook(meta, buildWebhook('checkout.session.async_payment_failed'));

    expect(payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'FAILED' },
    });
    expect(publish).toHaveBeenCalledWith(
      EVENTS.PAYMENT_FAILED,
      { orderId: 'order-1', paymentId: 'pay-1', reason: 'FAILED' },
      { correlationId: 'corr-1', eventId: 'evt_1' },
    );
  });

  it('marks EXPIRED and publishes on session expiration', async () => {
    const { service, payment, publish } = setup();

    await service.handleWebhook(meta, buildWebhook('checkout.session.expired'));

    expect(payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'EXPIRED' },
    });
    expect(publish).toHaveBeenCalledWith(
      EVENTS.PAYMENT_FAILED,
      { orderId: 'order-1', paymentId: 'pay-1', reason: 'EXPIRED' },
      { correlationId: 'corr-1', eventId: 'evt_1' },
    );
  });

  it.each(['checkout.session.expired', 'checkout.session.async_payment_failed'])(
    'ignores %s when the payment already succeeded',
    async (type) => {
      const { service, payment, publish, processedStripeEvent } = setup();
      payment.findUnique.mockResolvedValue(buildPayment({ status: 'SUCCEEDED' }));

      await service.handleWebhook(meta, buildWebhook(type));

      expect(payment.update).not.toHaveBeenCalled();
      expect(publish).not.toHaveBeenCalled();
      expect(processedStripeEvent.create).toHaveBeenCalledTimes(1);
    },
  );

  it('only records other event types', async () => {
    const { service, payment, publish, processedStripeEvent } = setup();

    await service.handleWebhook(meta, buildWebhook('charge.succeeded'));

    expect(payment.findUnique).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(processedStripeEvent.create).toHaveBeenCalledWith({
      data: { id: 'evt_1', type: 'charge.succeeded' },
    });
  });

  it('records unhandled session events without touching payments', async () => {
    const { service, payment, publish, processedStripeEvent } = setup();

    await service.handleWebhook(meta, buildWebhook('checkout.session.custom'));

    expect(payment.update).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(processedStripeEvent.create).toHaveBeenCalledTimes(1);
  });

  it('looks the payment up by session id first, then by order id', async () => {
    const { service, payment } = setup();
    payment.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(buildPayment());

    await service.handleWebhook(meta, buildWebhook('checkout.session.expired'));

    expect(payment.findUnique).toHaveBeenNthCalledWith(1, { where: { stripeSessionId: 'cs_1' } });
    expect(payment.findUnique).toHaveBeenNthCalledWith(2, { where: { orderId: 'order-1' } });
    expect(payment.update).toHaveBeenCalledTimes(1);
  });

  it('warns and records the event when there is no matching payment', async () => {
    const { service, payment, publish, processedStripeEvent, logger } = setup();
    payment.findUnique.mockResolvedValue(null);

    await expect(
      service.handleWebhook(meta, buildWebhook('checkout.session.async_payment_succeeded')),
    ).resolves.toEqual({ received: true, isDuplicate: false });

    expect(logger.warn).toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(processedStripeEvent.create).toHaveBeenCalledTimes(1);
  });

  it('throws 503 and does not record the event when publishing fails', async () => {
    const { service, payment, publish, processedStripeEvent } = setup();
    publish.mockRejectedValue(new Error('broker down'));

    await expect(
      getRpcError(service.handleWebhook(meta, buildWebhook('checkout.session.expired'))),
    ).resolves.toMatchObject({ statusCode: 503 });

    expect(payment.update).toHaveBeenCalledTimes(1);
    expect(processedStripeEvent.create).not.toHaveBeenCalled();
  });

  it('reports a duplicate when a concurrent delivery recorded the event first', async () => {
    const { service, processedStripeEvent } = setup();
    processedStripeEvent.create.mockRejectedValue(
      Object.assign(new Error('dup'), { code: 'P2002' }),
    );

    await expect(service.handleWebhook(meta, buildWebhook('charge.succeeded'))).resolves.toEqual({
      received: true,
      isDuplicate: true,
    });
  });

  it('rethrows unexpected errors when recording the event', async () => {
    const { service, processedStripeEvent } = setup();
    processedStripeEvent.create.mockRejectedValue(new Error('db down'));

    await expect(service.handleWebhook(meta, buildWebhook('charge.succeeded'))).rejects.toThrow(
      'db down',
    );
  });
});

import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import type { PinoLogger } from 'nestjs-pino';
import Stripe from 'stripe';
import { STRIPE_UNAVAILABLE_MESSAGE, StripeGateway } from './stripe.gateway.js';

const WEBHOOK_SECRET = 'whsec_test_secret';
const stripeForSigning = new Stripe('sk_test_signing');

function sign(payload: string, secret: string = WEBHOOK_SECRET): string {
  return stripeForSigning.webhooks.generateTestHeaderString({ payload, secret });
}

function setup() {
  const sessions = {
    create: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    retrieve: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    expire: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };
  const client = {
    checkout: { sessions },
    webhooks: stripeForSigning.webhooks,
  } as unknown as Stripe;
  const logger = { setContext: jest.fn(), error: jest.fn() };
  const config = { get: () => WEBHOOK_SECRET };
  const gateway = new StripeGateway(client, config as never, logger as unknown as PinoLogger);
  return { gateway, sessions, logger };
}

async function getRpcError(promise: Promise<unknown>): Promise<unknown> {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(RpcException);
  return (error as RpcException).getError();
}

describe('StripeGateway', () => {
  it('creates a session with the idempotency key', async () => {
    const { gateway, sessions } = setup();
    sessions.create.mockResolvedValue({ id: 'cs_1', url: 'https://stripe.test/cs_1' });

    const result = await gateway.createCheckoutSession({ mode: 'payment' }, 'key-1');

    expect(result).toEqual({ id: 'cs_1', url: 'https://stripe.test/cs_1' });
    expect(sessions.create).toHaveBeenCalledWith({ mode: 'payment' }, { idempotencyKey: 'key-1' });
  });

  it('maps stripe failures to 503 and logs only safe fields', async () => {
    const { gateway, sessions, logger } = setup();
    sessions.create.mockRejectedValue(
      Object.assign(new Error('boom'), { type: 'StripeAPIError', code: 'x' }),
    );

    await expect(getRpcError(gateway.createCheckoutSession({}, 'k'))).resolves.toMatchObject({
      statusCode: 503,
      message: STRIPE_UNAVAILABLE_MESSAGE,
    });
    expect(logger.error).toHaveBeenCalledWith(
      { operation: 'createCheckoutSession', stripeType: 'StripeAPIError', stripeCode: 'x', reason: 'boom' },
      expect.any(String),
    );
  });

  it('fails with 503 when the session has no url', async () => {
    const { gateway, sessions } = setup();
    sessions.create.mockResolvedValue({ id: 'cs_1', url: null });

    await expect(getRpcError(gateway.createCheckoutSession({}, 'k'))).resolves.toMatchObject({
      statusCode: 503,
    });
  });

  it('retrieves a session normalizing statuses', async () => {
    const { gateway, sessions } = setup();
    sessions.retrieve.mockResolvedValue({ id: 'cs_1', status: 'complete', payment_status: 'paid' });
    await expect(gateway.retrieveSession('cs_1')).resolves.toEqual({
      id: 'cs_1',
      status: 'complete',
      paymentStatus: 'paid',
    });

    sessions.retrieve.mockResolvedValue({ id: 'cs_1', status: 'weird', payment_status: null });
    await expect(gateway.retrieveSession('cs_1')).resolves.toEqual({
      id: 'cs_1',
      status: null,
      paymentStatus: null,
    });
  });

  it('expires a session and maps failures to 503', async () => {
    const { gateway, sessions } = setup();
    sessions.expire.mockResolvedValue({});
    await expect(gateway.expireSession('cs_1')).resolves.toBeUndefined();
    sessions.expire.mockRejectedValue(new Error('down'));
    await expect(getRpcError(gateway.expireSession('cs_1'))).resolves.toMatchObject({
      statusCode: 503,
    });
  });

  describe('constructWebhookEvent', () => {
    const payload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_1',
          object: 'checkout.session',
          payment_status: 'paid',
          metadata: { orderId: 'order-1' },
        },
      },
    });

    it('verifies a valid signature and extracts the session', () => {
      const { gateway } = setup();
      expect(gateway.constructWebhookEvent(Buffer.from(payload), sign(payload))).toEqual({
        id: 'evt_1',
        type: 'checkout.session.completed',
        session: { id: 'cs_1', paymentStatus: 'paid', orderId: 'order-1' },
      });
    });

    it('falls back to client_reference_id for the order id', () => {
      const { gateway } = setup();
      const body = JSON.stringify({
        id: 'evt_2',
        object: 'event',
        type: 'checkout.session.expired',
        data: { object: { id: 'cs_2', client_reference_id: 'order-2' } },
      });
      expect(gateway.constructWebhookEvent(Buffer.from(body), sign(body)).session).toEqual({
        id: 'cs_2',
        paymentStatus: null,
        orderId: 'order-2',
      });
    });

    it('returns no session for other event types', () => {
      const { gateway } = setup();
      const body = JSON.stringify({
        id: 'evt_3',
        object: 'event',
        type: 'charge.succeeded',
        data: { object: { id: 'ch_1' } },
      });
      expect(gateway.constructWebhookEvent(Buffer.from(body), sign(body)).session).toBeNull();
    });

    it('returns no session when the object has no id', () => {
      const { gateway } = setup();
      const body = JSON.stringify({
        id: 'evt_4',
        object: 'event',
        type: 'checkout.session.expired',
        data: { object: {} },
      });
      expect(gateway.constructWebhookEvent(Buffer.from(body), sign(body)).session).toBeNull();
    });

    it('rejects a signature made with another secret', () => {
      const { gateway } = setup();
      let thrown: unknown;
      try {
        gateway.constructWebhookEvent(Buffer.from(payload), sign(payload, 'whsec_other'));
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(RpcException);
      expect((thrown as RpcException).getError()).toMatchObject({
        statusCode: 400,
        message: 'Firma del webhook inválida.',
      });
    });

    it('rejects a tampered body', () => {
      const { gateway } = setup();
      expect(() =>
        gateway.constructWebhookEvent(Buffer.from(`${payload} `), sign(payload)),
      ).toThrow(RpcException);
    });
  });
});

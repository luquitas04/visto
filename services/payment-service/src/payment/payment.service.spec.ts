import { jest } from '@jest/globals';
import { RpcException } from '@nestjs/microservices';
import {
  ExpireCheckoutSessionOutcome,
  PaymentStatus,
  Role,
  type CreateCheckoutSessionPayload,
  type MessageMeta,
} from '@visto/contracts';
import { createRpcError } from '@visto/nest-common';
import type { Payment } from '../generated/prisma/client.js';
import type { StripeGateway } from '../stripe/stripe.gateway.js';
import { PaymentService } from './payment.service.js';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const MIN_EXPIRES_AT = new Date(NOW.getTime() + 31 * 60_000);
const meta: MessageMeta = { correlationId: 'corr-1', userId: 'user-1', role: Role.CUSTOMER };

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
    expiresAt: MIN_EXPIRES_AT,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function buildPayload(
  overrides: Partial<CreateCheckoutSessionPayload> = {},
): CreateCheckoutSessionPayload {
  return {
    orderId: 'order-1',
    items: [
      { name: 'Aviator', unitPrice: 1000, quantity: 2, imageUrl: 'https://cdn.test/a.jpg' },
      { name: 'Wayfarer', unitPrice: 500, quantity: 2, imageUrl: null },
    ],
    total: 3000,
    expiresAt: new Date(NOW.getTime() + 60 * 60_000).toISOString(),
    ...overrides,
  };
}

function setup() {
  const payment = {
    findUnique: jest.fn<(args: unknown) => Promise<Payment | null>>(),
    create: jest.fn<(args: { data: Partial<Payment> }) => Promise<Payment>>(),
    update: jest.fn<(args: unknown) => Promise<Payment>>(),
  };
  payment.findUnique.mockResolvedValue(null);
  payment.create.mockImplementation(({ data }) => Promise.resolve(buildPayment(data)));
  payment.update.mockResolvedValue(buildPayment());
  const stripe = {
    createCheckoutSession: jest.fn<StripeGateway['createCheckoutSession']>(),
    retrieveSession: jest.fn<StripeGateway['retrieveSession']>(),
    expireSession: jest.fn<StripeGateway['expireSession']>(),
  };
  stripe.createCheckoutSession.mockResolvedValue({
    id: 'cs_1',
    url: 'https://checkout.stripe.com/cs_1',
  });
  stripe.expireSession.mockResolvedValue(undefined);
  const values: Record<string, string> = {
    CHECKOUT_SUCCESS_URL: 'http://localhost:3001/orders/{ORDER_ID}?checkout=success',
    CHECKOUT_CANCEL_URL: 'http://localhost:3001/orders/{ORDER_ID}?checkout=cancelled',
  };
  const config = { get: (key: string) => values[key] };
  const service = new PaymentService(
    { payment } as never,
    stripe as unknown as StripeGateway,
    config as never,
  );
  return { service, payment, stripe };
}

async function expectRpcError(promise: Promise<unknown>, statusCode: number, message?: string) {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(RpcException);
  expect((error as RpcException).getError()).toMatchObject(
    message === undefined ? { statusCode } : { statusCode, message },
  );
}

type LineItems = { price_data: { product_data: object } }[];

describe('PaymentService', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('createCheckoutSession', () => {
    it('requires an authenticated user', async () => {
      const { service } = setup();
      await expectRpcError(
        service.createCheckoutSession({ correlationId: 'c' }, buildPayload()),
        401,
      );
    });

    it.each([
      ['empty items', { items: [], total: 0 }],
      [
        'zero quantity',
        { items: [{ name: 'A', unitPrice: 10, quantity: 0, imageUrl: null }], total: 0 },
      ],
      [
        'fractional quantity',
        { items: [{ name: 'A', unitPrice: 10, quantity: 1.5, imageUrl: null }], total: 15 },
      ],
      [
        'negative price',
        { items: [{ name: 'A', unitPrice: -10, quantity: 1, imageUrl: null }], total: -10 },
      ],
      [
        'fractional price',
        { items: [{ name: 'A', unitPrice: 10.5, quantity: 2, imageUrl: null }], total: 21 },
      ],
    ])('rejects %s with 400', async (_label, overrides) => {
      const { service, stripe } = setup();
      await expectRpcError(
        service.createCheckoutSession(meta, buildPayload(overrides)),
        400,
        'Los ítems del pago no son válidos.',
      );
      expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('rejects a total that does not match the items', async () => {
      const { service, stripe } = setup();
      await expectRpcError(
        service.createCheckoutSession(meta, buildPayload({ total: 2999 })),
        400,
        'El total del pago no coincide con los ítems.',
      );
      expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('allows zero priced items', async () => {
      const { service } = setup();
      await expect(
        service.createCheckoutSession(
          meta,
          buildPayload({
            items: [{ name: 'Gift', unitPrice: 0, quantity: 1, imageUrl: null }],
            total: 0,
          }),
        ),
      ).resolves.toBeDefined();
    });

    it('creates the stripe session with converted amounts, ids and urls', async () => {
      const { service, stripe } = setup();

      await service.createCheckoutSession(meta, buildPayload());

      expect(stripe.createCheckoutSession).toHaveBeenCalledTimes(1);
      const [params, key] = stripe.createCheckoutSession.mock.calls[0]!;
      expect(key).toBe('checkout-session-order-1');
      expect(params).toMatchObject({
        mode: 'payment',
        client_reference_id: 'order-1',
        metadata: { orderId: 'order-1', userId: 'user-1' },
        success_url: 'http://localhost:3001/orders/order-1?checkout=success',
        cancel_url: 'http://localhost:3001/orders/order-1?checkout=cancelled',
        line_items: [
          {
            quantity: 2,
            price_data: {
              currency: 'ars',
              unit_amount: 100000,
              product_data: { name: 'Aviator', images: ['https://cdn.test/a.jpg'] },
            },
          },
          {
            quantity: 2,
            price_data: { currency: 'ars', unit_amount: 50000, product_data: { name: 'Wayfarer' } },
          },
        ],
      });
      const lineItems = params.line_items as LineItems;
      expect(lineItems[1]!.price_data.product_data).not.toHaveProperty('images');
    });

    it.each([null, 'http://cdn.test/a.jpg', '/relative.jpg', 'not a url'])(
      'omits images for %s',
      async (imageUrl) => {
        const { service, stripe } = setup();
        await service.createCheckoutSession(
          meta,
          buildPayload({ items: [{ name: 'A', unitPrice: 10, quantity: 1, imageUrl }], total: 10 }),
        );
        const params = stripe.createCheckoutSession.mock.calls[0]![0];
        expect((params.line_items as LineItems)[0]!.price_data.product_data).not.toHaveProperty(
          'images',
        );
      },
    );

    it('uses the requested expiration when it is later than now + 31 minutes', async () => {
      const { service, stripe } = setup();
      const requested = new Date(NOW.getTime() + 2 * 60 * 60_000);

      const result = await service.createCheckoutSession(
        meta,
        buildPayload({ expiresAt: requested.toISOString() }),
      );

      expect(stripe.createCheckoutSession.mock.calls[0]![0].expires_at).toBe(
        requested.getTime() / 1000,
      );
      expect(result.expiresAt).toBe(requested.toISOString());
    });

    it('floors the expiration at now + 31 minutes', async () => {
      const { service, stripe, payment } = setup();

      const result = await service.createCheckoutSession(
        meta,
        buildPayload({ expiresAt: new Date(NOW.getTime() + 60_000).toISOString() }),
      );

      expect(stripe.createCheckoutSession.mock.calls[0]![0].expires_at).toBe(
        MIN_EXPIRES_AT.getTime() / 1000,
      );
      expect(result.expiresAt).toBe(MIN_EXPIRES_AT.toISOString());
      expect(payment.create.mock.calls[0]![0].data.expiresAt).toEqual(MIN_EXPIRES_AT);
    });

    it('floors the expiration when the requested date is invalid', async () => {
      const { service } = setup();
      const result = await service.createCheckoutSession(
        meta,
        buildPayload({ expiresAt: 'garbage' }),
      );
      expect(result.expiresAt).toBe(MIN_EXPIRES_AT.toISOString());
    });

    it('persists a pending payment and returns the result', async () => {
      const { service, payment } = setup();

      const result = await service.createCheckoutSession(meta, buildPayload());

      expect(payment.create).toHaveBeenCalledWith({
        data: {
          orderId: 'order-1',
          userId: 'user-1',
          stripeSessionId: 'cs_1',
          checkoutUrl: 'https://checkout.stripe.com/cs_1',
          amount: 3000,
          currency: 'ars',
          status: PaymentStatus.PENDING,
          expiresAt: new Date(NOW.getTime() + 60 * 60_000),
        },
      });
      expect(result).toEqual({
        paymentId: 'pay-1',
        sessionId: 'cs_1',
        checkoutUrl: 'https://checkout.stripe.com/cs_1',
        expiresAt: new Date(NOW.getTime() + 60 * 60_000).toISOString(),
      });
    });

    it('returns the existing pending payment without a new session', async () => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment());

      const result = await service.createCheckoutSession(meta, buildPayload());

      expect(result.sessionId).toBe('cs_1');
      expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
      expect(payment.create).not.toHaveBeenCalled();
    });

    it.each(['SUCCEEDED', 'FAILED', 'EXPIRED'] as const)(
      'rejects with 409 when the payment is %s',
      async (status) => {
        const { service, payment } = setup();
        payment.findUnique.mockResolvedValue(buildPayment({ status }));
        await expectRpcError(
          service.createCheckoutSession(meta, buildPayload()),
          409,
          'El pago de este pedido ya fue procesado.',
        );
      },
    );

    it('returns the concurrent payment when the insert hits the unique order', async () => {
      const { service, payment } = setup();
      payment.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(buildPayment());
      payment.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));

      const result = await service.createCheckoutSession(meta, buildPayload());

      expect(result.paymentId).toBe('pay-1');
    });

    it('rethrows unexpected persistence errors', async () => {
      const { service, payment } = setup();
      payment.create.mockRejectedValue(new Error('db down'));
      await expect(service.createCheckoutSession(meta, buildPayload())).rejects.toThrow('db down');
    });

    it('rethrows a unique violation when no payment can be found', async () => {
      const { service, payment } = setup();
      payment.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
      await expect(service.createCheckoutSession(meta, buildPayload())).rejects.toThrow('dup');
    });

    it('propagates the 503 from stripe and persists nothing', async () => {
      const { service, stripe, payment } = setup();
      stripe.createCheckoutSession.mockRejectedValue(createRpcError(503, 'down'));
      await expectRpcError(service.createCheckoutSession(meta, buildPayload()), 503, 'down');
      expect(payment.create).not.toHaveBeenCalled();
    });
  });

  describe('expireCheckoutSession', () => {
    it('returns NOT_FOUND without a payment', async () => {
      const { service } = setup();
      await expect(service.expireCheckoutSession({ orderId: 'order-1' })).resolves.toEqual({
        orderId: 'order-1',
        outcome: ExpireCheckoutSessionOutcome.NOT_FOUND,
      });
    });

    it('returns ALREADY_PAID for a succeeded payment', async () => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment({ status: 'SUCCEEDED' }));
      await expect(service.expireCheckoutSession({ orderId: 'order-1' })).resolves.toMatchObject({
        outcome: ExpireCheckoutSessionOutcome.ALREADY_PAID,
      });
      expect(stripe.retrieveSession).not.toHaveBeenCalled();
    });

    it.each(['FAILED', 'EXPIRED'] as const)('returns EXPIRED for a %s payment', async (status) => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment({ status }));
      await expect(service.expireCheckoutSession({ orderId: 'order-1' })).resolves.toMatchObject({
        outcome: ExpireCheckoutSessionOutcome.EXPIRED,
      });
      expect(stripe.retrieveSession).not.toHaveBeenCalled();
    });

    it.each(['paid', 'no_payment_required'] as const)(
      'marks SUCCEEDED and returns ALREADY_PAID for a complete session (%s)',
      async (paymentStatus) => {
        const { service, payment, stripe } = setup();
        payment.findUnique.mockResolvedValue(buildPayment());
        stripe.retrieveSession.mockResolvedValue({ id: 'cs_1', status: 'complete', paymentStatus });

        await expect(service.expireCheckoutSession({ orderId: 'order-1' })).resolves.toMatchObject({
          outcome: ExpireCheckoutSessionOutcome.ALREADY_PAID,
        });
        expect(payment.update).toHaveBeenCalledWith({
          where: { id: 'pay-1' },
          data: { status: PaymentStatus.SUCCEEDED },
        });
        expect(stripe.expireSession).not.toHaveBeenCalled();
      },
    );

    it('rejects with 409 for a complete but unpaid session', async () => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment());
      stripe.retrieveSession.mockResolvedValue({
        id: 'cs_1',
        status: 'complete',
        paymentStatus: 'unpaid',
      });
      await expectRpcError(service.expireCheckoutSession({ orderId: 'order-1' }), 409);
      expect(payment.update).not.toHaveBeenCalled();
    });

    it('expires an open session through stripe', async () => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment());
      stripe.retrieveSession.mockResolvedValue({
        id: 'cs_1',
        status: 'open',
        paymentStatus: 'unpaid',
      });

      await expect(service.expireCheckoutSession({ orderId: 'order-1' })).resolves.toMatchObject({
        outcome: ExpireCheckoutSessionOutcome.EXPIRED,
      });
      expect(stripe.expireSession).toHaveBeenCalledWith('cs_1');
      expect(payment.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: { status: PaymentStatus.EXPIRED },
      });
    });

    it('marks EXPIRED without calling expire when stripe already expired it', async () => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment());
      stripe.retrieveSession.mockResolvedValue({
        id: 'cs_1',
        status: 'expired',
        paymentStatus: 'unpaid',
      });

      await expect(service.expireCheckoutSession({ orderId: 'order-1' })).resolves.toMatchObject({
        outcome: ExpireCheckoutSessionOutcome.EXPIRED,
      });
      expect(stripe.expireSession).not.toHaveBeenCalled();
      expect(payment.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: { status: PaymentStatus.EXPIRED },
      });
    });

    it('propagates stripe 503 errors and keeps the payment pending', async () => {
      const { service, payment, stripe } = setup();
      payment.findUnique.mockResolvedValue(buildPayment());
      stripe.retrieveSession.mockRejectedValue(createRpcError(503, 'down'));
      await expectRpcError(service.expireCheckoutSession({ orderId: 'order-1' }), 503, 'down');
      expect(payment.update).not.toHaveBeenCalled();
    });
  });
});

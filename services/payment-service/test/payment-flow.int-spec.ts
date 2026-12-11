import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { EVENTS, Role, type MessageMeta } from '@visto/contracts';
import { EventPublisher } from '@visto/nest-common';
import { PinoLogger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { PaymentController } from '../src/payment/payment.controller.js';
import { PaymentService } from '../src/payment/payment.service.js';
import { WebhookService } from '../src/payment/webhook.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { StripeGateway } from '../src/stripe/stripe.gateway.js';
import { STRIPE_CLIENT } from '../src/stripe/stripe.constants.js';
import { applyMigrations, startPostgres } from './support/containers.js';

const WEBHOOK_SECRET = 'whsec_integration';
const signer = new Stripe('sk_test_integration');
const meta: MessageMeta = { correlationId: 'corr-int', userId: randomUUID(), role: Role.CUSTOMER };

describe('payment flow (integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let prisma: PrismaService;
  let controller: PaymentController;
  let closeApp: () => Promise<void>;
  let sessionCounter = 0;
  const createSession = jest.fn<(...args: unknown[]) => Promise<{ id: string; url: string }>>();
  const publish = jest.fn<(...args: unknown[]) => Promise<unknown>>();

  beforeAll(async () => {
    postgres = await startPostgres();
    const databaseUrl = postgres.getConnectionUri();
    await applyMigrations(databaseUrl);
    const values: Record<string, string> = {
      DATABASE_URL: databaseUrl,
      STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      CHECKOUT_SUCCESS_URL: 'http://localhost:3001/orders/{ORDER_ID}?checkout=success',
      CHECKOUT_CANCEL_URL: 'http://localhost:3001/orders/{ORDER_ID}?checkout=cancelled',
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentController],
      providers: [
        PaymentService,
        WebhookService,
        PrismaService,
        { provide: ConfigService, useValue: { get: (key: string) => values[key] } },
        { provide: STRIPE_CLIENT, useValue: signer },
        {
          provide: StripeGateway,
          useFactory: () => {
            const real = new StripeGateway(
              signer,
              { get: () => WEBHOOK_SECRET } as never,
              { setContext: () => undefined, error: () => undefined } as never,
            );
            return Object.assign(real, { createCheckoutSession: createSession });
          },
        },
        { provide: EventPublisher, useValue: { publish } },
        {
          provide: PinoLogger,
          useValue: { setContext: () => undefined, warn: () => undefined, error: () => undefined },
        },
      ],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    controller = moduleRef.get(PaymentController);
    closeApp = async () => {
      await moduleRef.close();
      await postgres.stop();
    };
  });

  afterAll(async () => {
    await closeApp();
  });

  beforeEach(() => {
    createSession.mockReset();
    publish.mockReset();
    publish.mockResolvedValue({});
    createSession.mockImplementation(() => {
      sessionCounter += 1;
      return Promise.resolve({
        id: `cs_int_${sessionCounter}`,
        url: `https://checkout.stripe.com/cs_int_${sessionCounter}`,
      });
    });
  });

  function buildCreatePayload(orderId: string) {
    return {
      orderId,
      items: [{ name: 'Aviator', unitPrice: 1000, quantity: 3, imageUrl: null }],
      total: 3000,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    };
  }

  function buildWebhookBody(eventId: string, sessionId: string, orderId: string) {
    const payload = JSON.stringify({
      id: eventId,
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          object: 'checkout.session',
          payment_status: 'paid',
          metadata: { orderId },
        },
      },
    });
    return {
      rawBodyBase64: Buffer.from(payload).toString('base64'),
      signature: signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }),
    };
  }

  it('creates a checkout session once per order', async () => {
    const orderId = randomUUID();

    const first = await controller.createCheckoutSession({
      meta,
      data: buildCreatePayload(orderId),
    });
    const second = await controller.createCheckoutSession({
      meta,
      data: buildCreatePayload(orderId),
    });

    expect(second).toEqual(first);
    expect(createSession).toHaveBeenCalledTimes(1);
    await expect(prisma.payment.count({ where: { orderId } })).resolves.toBe(1);
    const stored = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(stored).toMatchObject({ amount: 3000, currency: 'ars', status: 'PENDING' });
  });

  it('processes a webhook delivered twice with one publish and one processed event', async () => {
    const orderId = randomUUID();
    const eventId = `evt_${randomUUID()}`;
    const session = await controller.createCheckoutSession({
      meta,
      data: buildCreatePayload(orderId),
    });
    const body = buildWebhookBody(eventId, session.sessionId, orderId);

    const first = await controller.handleWebhook({ meta, data: body });
    const second = await controller.handleWebhook({ meta, data: body });

    expect(first).toEqual({ received: true, isDuplicate: false });
    expect(second).toEqual({ received: true, isDuplicate: true });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      EVENTS.PAYMENT_SUCCEEDED,
      { orderId, paymentId: session.paymentId, amount: 3000 },
      { correlationId: 'corr-int', eventId },
    );
    await expect(prisma.processedStripeEvent.count({ where: { id: eventId } })).resolves.toBe(1);
    await expect(prisma.payment.findUniqueOrThrow({ where: { orderId } })).resolves.toMatchObject({
      status: 'SUCCEEDED',
    });
  });

  it('does not record the event when publishing fails and succeeds on redelivery', async () => {
    const orderId = randomUUID();
    const eventId = `evt_${randomUUID()}`;
    const session = await controller.createCheckoutSession({
      meta,
      data: buildCreatePayload(orderId),
    });
    const body = buildWebhookBody(eventId, session.sessionId, orderId);
    publish.mockRejectedValueOnce(new Error('broker down'));

    await expect(controller.handleWebhook({ meta, data: body })).rejects.toBeDefined();
    await expect(prisma.processedStripeEvent.count({ where: { id: eventId } })).resolves.toBe(0);

    await expect(controller.handleWebhook({ meta, data: body })).resolves.toEqual({
      received: true,
      isDuplicate: false,
    });
    expect(publish).toHaveBeenCalledTimes(2);
    await expect(prisma.processedStripeEvent.count({ where: { id: eventId } })).resolves.toBe(1);
  });
});

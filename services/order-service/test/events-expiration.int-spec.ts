import { PrismaPg } from '@prisma/adapter-pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { ExpireCheckoutSessionOutcome, EVENTS, PaymentFailureReason } from '@visto/contracts';
import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { PinoLogger } from 'nestjs-pino';
import type { CartClient } from '../src/clients/cart-client.service.js';
import type { CatalogClient } from '../src/clients/catalog-client.service.js';
import type { PaymentClient } from '../src/clients/payment-client.service.js';
import { PaymentEventsService } from '../src/events/payment-events.service.js';
import { ExpirationService } from '../src/expiration/expiration.service.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { OrderLifecycleService } from '../src/orders/order-lifecycle.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { applyMigrations, startPostgres } from './support/containers.js';

describe('payment events and expiration (integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let prisma: PrismaClient;
  const confirmStock = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const releaseStock = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const clearCart = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
  const expireCheckoutSession = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve({ outcome: ExpireCheckoutSessionOutcome.EXPIRED }),
  );
  const logger = {
    setContext: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  } as unknown as PinoLogger;
  let lifecycle: OrderLifecycleService;
  let events: PaymentEventsService;
  let expiration: ExpirationService;

  beforeAll(async () => {
    postgres = await startPostgres();
    const url = postgres.getConnectionUri();
    await applyMigrations(url);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const prismaService = prisma as unknown as PrismaService;
    lifecycle = new OrderLifecycleService(
      prismaService,
      { confirmStock, releaseStock } as unknown as CatalogClient,
      { clearCart } as unknown as CartClient,
      logger,
    );
    events = new PaymentEventsService(prismaService, lifecycle, logger);
    expiration = new ExpirationService(
      prismaService,
      { expireCheckoutSession } as unknown as PaymentClient,
      lifecycle,
      logger,
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.stop();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const createOrder = (expiresAt: Date) =>
    prisma.order.create({
      data: { userId: randomUUID(), total: 1000, itemCount: 1, expiresAt },
    });

  it('cancels an expired pending order and releases its stock', async () => {
    const order = await createOrder(new Date(Date.now() - 60_000));
    await expiration.runOnce();
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe('CANCELLED');
    expect(stored.cancelReason).toBe('EXPIRED');
    expect(stored.sideEffectsSettledAt).not.toBeNull();
    expect(releaseStock).toHaveBeenCalledWith({ orderId: order.id }, expect.anything());
  });

  it('does not touch pending orders that have not expired', async () => {
    const order = await createOrder(new Date(Date.now() + 600_000));
    await expiration.runOnce();
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe('PENDING_PAYMENT');
  });

  it('transitions once and records one processed event when the same event arrives twice', async () => {
    const order = await createOrder(new Date(Date.now() + 600_000));
    const event = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      correlationId: 'corr-1',
      data: { orderId: order.id, paymentId: randomUUID(), amount: 1000 },
    };
    await events.handlePaymentSucceeded(event);
    await events.handlePaymentSucceeded(event);
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe('PAID');
    expect(confirmStock).toHaveBeenCalledTimes(1);
    const recorded = await prisma.processedEvent.findMany({ where: { eventId: event.eventId } });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.eventName).toBe(EVENTS.PAYMENT_SUCCEEDED);
  });

  it('cancels the order on payment.failed', async () => {
    const order = await createOrder(new Date(Date.now() + 600_000));
    await events.handlePaymentFailed({
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      correlationId: 'corr-2',
      data: { orderId: order.id, paymentId: randomUUID(), reason: PaymentFailureReason.FAILED },
    });
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe('CANCELLED');
    expect(stored.cancelReason).toBe('PAYMENT_FAILED');
  });
});

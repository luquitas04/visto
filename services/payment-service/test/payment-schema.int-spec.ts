import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { applyMigrations, startPostgres } from './support/containers.js';

describe('payment-service schema (integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let prisma: PrismaClient;

  beforeAll(async () => {
    postgres = await startPostgres();
    const url = postgres.getConnectionUri();
    await applyMigrations(url);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.stop();
  });

  const buildPaymentData = () => ({
    orderId: randomUUID(),
    userId: randomUUID(),
    stripeSessionId: `cs_${randomUUID()}`,
    checkoutUrl: 'https://checkout.stripe.com/c/pay/test',
    amount: 250000,
    currency: 'ars',
    expiresAt: new Date(Date.now() + 60_000),
  });

  it('creates a payment as pending', async () => {
    const payment = await prisma.payment.create({ data: buildPaymentData() });
    expect(payment.status).toBe('PENDING');
  });

  it('rejects a second payment for the same order', async () => {
    const data = buildPaymentData();
    await prisma.payment.create({ data });
    await expect(
      prisma.payment.create({ data: { ...buildPaymentData(), orderId: data.orderId } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a duplicated stripe session id', async () => {
    const data = buildPaymentData();
    await prisma.payment.create({ data });
    await expect(
      prisma.payment.create({ data: { ...buildPaymentData(), stripeSessionId: data.stripeSessionId } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a duplicated stripe event id', async () => {
    const data = { id: `evt_${randomUUID()}`, type: 'checkout.session.completed' };
    await prisma.processedStripeEvent.create({ data });
    await expect(prisma.processedStripeEvent.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });
});

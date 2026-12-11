import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { applyMigrations, startPostgres } from './support/containers.js';

describe('order-service schema (integration)', () => {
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

  const buildOrderData = (checkoutSessionId?: string) => ({
    userId: randomUUID(),
    total: 250000,
    itemCount: 2,
    checkoutSessionId,
    expiresAt: new Date(Date.now() + 60_000),
  });

  const buildItemData = () => ({
    variantId: randomUUID(),
    productId: randomUUID(),
    productSlug: 'classic-frame',
    productName: 'Classic Frame',
    colorName: 'Black',
    sku: 'CF-BLK',
    unitPrice: 125000,
    quantity: 2,
    lineTotal: 250000,
  });

  it('creates an order pending payment with its items', async () => {
    const order = await prisma.order.create({
      data: { ...buildOrderData(), items: { create: [buildItemData()] } },
      include: { items: true },
    });
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(order.items).toHaveLength(1);
    expect(order.items[0]?.imageUrl).toBeNull();
  });

  it('rejects a duplicated checkout session id', async () => {
    const checkoutSessionId = `cs_${randomUUID()}`;
    await prisma.order.create({ data: buildOrderData(checkoutSessionId) });
    await expect(prisma.order.create({ data: buildOrderData(checkoutSessionId) })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('allows many orders without a checkout session id', async () => {
    await prisma.order.create({ data: buildOrderData() });
    await expect(prisma.order.create({ data: buildOrderData() })).resolves.toBeDefined();
  });

  it('deletes the items when the order is deleted', async () => {
    const order = await prisma.order.create({
      data: { ...buildOrderData(), items: { create: [buildItemData(), buildItemData()] } },
    });
    await prisma.order.delete({ where: { id: order.id } });
    await expect(prisma.orderItem.count({ where: { orderId: order.id } })).resolves.toBe(0);
  });

  it('rejects an item that references a missing order', async () => {
    await expect(
      prisma.orderItem.create({ data: { ...buildItemData(), orderId: randomUUID() } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('rejects a duplicated processed event id', async () => {
    const data = { eventId: randomUUID(), eventName: 'payment.succeeded' };
    await prisma.processedEvent.create({ data });
    await expect(prisma.processedEvent.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });
});

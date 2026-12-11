import { PrismaPg } from '@prisma/adapter-pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { jest } from '@jest/globals';
import { OrderStatus, Role, type CartItemView, type CartView } from '@visto/contracts';
import { randomUUID } from 'node:crypto';
import type { PinoLogger } from 'nestjs-pino';
import type { CartClient } from '../src/clients/cart-client.service.js';
import type { CatalogClient } from '../src/clients/catalog-client.service.js';
import type { PaymentClient } from '../src/clients/payment-client.service.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { OrderCreationService } from '../src/orders/order-creation.service.js';
import { OrderLifecycleService } from '../src/orders/order-lifecycle.service.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { PendingOrderCanceller } from '../src/orders/pending-order-canceller.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { applyMigrations, startPostgres } from './support/containers.js';

const SESSION_EXPIRES_AT = '2030-01-01T00:30:00.000Z';

function cartItem(overrides: Partial<CartItemView>): CartItemView {
  return {
    variantId: randomUUID(),
    productId: randomUUID(),
    productSlug: 'classic',
    productName: 'Classic',
    colorName: 'Black',
    sku: 'CL-BLK',
    imageUrl: 'https://img/1.png',
    quantity: 2,
    unitPrice: 125000,
    lineTotal: 250000,
    availableStock: 10,
    isPurchasable: true,
    ...overrides,
  };
}

describe('order creation and queries (integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let prisma: PrismaClient;
  let creation: OrderCreationService;
  let orders: OrdersService;
  let cart: CartView;

  const metaOf = (userId: string) => ({ correlationId: 'corr-1', userId, role: Role.CUSTOMER });

  beforeAll(async () => {
    postgres = await startPostgres();
    const url = postgres.getConnectionUri();
    await applyMigrations(url);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

    const ok = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({}));
    const catalog = { reserveStock: ok, releaseStock: ok, confirmStock: ok };
    const cartClient = { getCart: () => Promise.resolve(cart), clearCart: ok };
    const payment = {
      createCheckoutSession: () =>
        Promise.resolve({
          paymentId: randomUUID(),
          sessionId: `cs_${randomUUID()}`,
          checkoutUrl: 'https://checkout/x',
          expiresAt: SESSION_EXPIRES_AT,
        }),
      expireCheckoutSession: (payload: { orderId: string }) =>
        Promise.resolve({ orderId: payload.orderId, outcome: 'EXPIRED' }),
    };
    const logger = { setContext: jest.fn(), error: jest.fn(), warn: jest.fn() } as unknown as PinoLogger;
    const prismaService = prisma as unknown as PrismaService;
    const lifecycle = new OrderLifecycleService(
      prismaService,
      catalog as unknown as CatalogClient,
      cartClient as unknown as CartClient,
      logger,
    );
    const canceller = new PendingOrderCanceller(payment as unknown as PaymentClient, lifecycle);
    creation = new OrderCreationService(
      prismaService,
      catalog as unknown as CatalogClient,
      cartClient as unknown as CartClient,
      payment as unknown as PaymentClient,
      lifecycle,
      canceller,
      { publish: ok } as never,
      logger,
    );
    orders = new OrdersService(prismaService, lifecycle, canceller);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.stop();
  });

  it('persists the order and copies cart prices into its items', async () => {
    const userId = randomUUID();
    const first = cartItem({});
    const second = cartItem({ quantity: 1, unitPrice: 90000, lineTotal: 90000, imageUrl: null });
    cart = { items: [first, second], itemCount: 3, subtotal: 340000, hasUnavailableItems: false };

    const result = await creation.create(metaOf(userId));

    const stored = await prisma.order.findUniqueOrThrow({
      where: { id: result.orderId },
      include: { items: true },
    });
    expect(stored).toMatchObject({
      userId,
      status: 'PENDING_PAYMENT',
      total: 340000,
      itemCount: 3,
    });
    expect(stored.checkoutSessionId).toMatch(/^cs_/);
    expect(stored.expiresAt.toISOString()).toBe(SESSION_EXPIRES_AT);
    expect(stored.items).toHaveLength(2);
    const storedFirst = stored.items.find((item) => item.variantId === first.variantId);
    expect(storedFirst).toMatchObject({
      productName: 'Classic',
      colorName: 'Black',
      sku: 'CL-BLK',
      unitPrice: 125000,
      quantity: 2,
      lineTotal: 250000,
      imageUrl: 'https://img/1.png',
    });
    expect(result.checkoutUrl).toBe('https://checkout/x');
  });

  it('replaces the previous pending order with the REPLACED reason', async () => {
    const userId = randomUUID();
    cart = { items: [cartItem({})], itemCount: 2, subtotal: 250000, hasUnavailableItems: false };
    const firstOrder = await creation.create(metaOf(userId));
    const secondOrder = await creation.create(metaOf(userId));

    const replaced = await prisma.order.findUniqueOrThrow({ where: { id: firstOrder.orderId } });
    const current = await prisma.order.findUniqueOrThrow({ where: { id: secondOrder.orderId } });
    expect(replaced).toMatchObject({ status: 'CANCELLED', cancelReason: 'REPLACED' });
    expect(current.status).toBe('PENDING_PAYMENT');
  });

  it('isolates orders by user in getMine and listMine', async () => {
    const owner = randomUUID();
    const other = randomUUID();
    cart = { items: [cartItem({})], itemCount: 2, subtotal: 250000, hasUnavailableItems: false };
    const { orderId } = await creation.create(metaOf(owner));

    await expect(orders.getMine(metaOf(owner), { id: orderId })).resolves.toMatchObject({
      id: orderId,
      status: OrderStatus.PENDING_PAYMENT,
    });
    await expect(orders.getMine(metaOf(other), { id: orderId })).rejects.toMatchObject({
      error: { statusCode: 404 },
    });

    const mine = await orders.listMine(metaOf(owner), { page: 1, pageSize: 10 });
    expect(mine.meta.total).toBe(1);
    expect(mine.data.map((order) => order.id)).toEqual([orderId]);
    const theirs = await orders.listMine(metaOf(other), { page: 1, pageSize: 10 });
    expect(theirs).toEqual({ data: [], meta: { page: 1, pageSize: 10, total: 0 } });
  });
});

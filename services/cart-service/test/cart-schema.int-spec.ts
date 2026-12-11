import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { applyMigrations, startPostgres } from './support/containers.js';

describe('cart-service schema (integration)', () => {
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

  it('rejects a duplicated cart item for the same user and variant', async () => {
    const data = { userId: randomUUID(), variantId: randomUUID(), quantity: 1 };
    await prisma.cartItem.create({ data });
    await expect(prisma.cartItem.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('allows the same variant for different users', async () => {
    const variantId = randomUUID();
    await prisma.cartItem.create({ data: { userId: randomUUID(), variantId, quantity: 1 } });
    await expect(
      prisma.cartItem.create({ data: { userId: randomUUID(), variantId, quantity: 2 } }),
    ).resolves.toMatchObject({ quantity: 2 });
  });

  it('rejects a duplicated wishlist item for the same user and product', async () => {
    const data = { userId: randomUUID(), productId: randomUUID() };
    await prisma.wishlistItem.create({ data });
    await expect(prisma.wishlistItem.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });
});

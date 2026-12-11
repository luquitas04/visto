import { PrismaPg } from '@prisma/adapter-pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import * as argon2 from 'argon2';
import { PrismaClient, Role } from '../src/generated/prisma/client.js';
import { seedAdmin } from '../src/seed/seed-admin.js';
import { applyMigrations, startPostgres } from './support/containers.js';

const ADMIN_CONFIG = {
  email: ' Admin@Example.com ',
  password: 'admin-password-123',
  firstName: 'Root',
  lastName: 'Admin',
};

describe('admin seed (integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let prisma: PrismaClient;

  const runSeed = (config = ADMIN_CONFIG): Promise<void> =>
    seedAdmin(config, {
      prisma,
      hashPassword: (password) => argon2.hash(password, { type: argon2.argon2id }),
      logger: { log: () => undefined },
    });

  beforeAll(async () => {
    postgres = await startPostgres();
    await applyMigrations(postgres.getConnectionUri());
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: postgres.getConnectionUri(), max: 2 }),
    });
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE refresh_tokens, users CASCADE');
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.stop();
  });

  it('creates a single ADMIN user and keeps the password on the second run', async () => {
    await runSeed();
    const first = await prisma.user.findMany();
    await runSeed();
    const second = await prisma.user.findMany();

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({ email: 'admin@example.com', role: Role.ADMIN });
    expect(second[0]?.passwordHash).toBe(first[0]?.passwordHash);
    expect(await argon2.verify(second[0]?.passwordHash ?? '', ADMIN_CONFIG.password)).toBe(true);
  });

  it('promotes an existing customer without touching the password', async () => {
    const customer = await prisma.user.create({
      data: {
        email: 'admin@example.com',
        passwordHash: 'existing-hash',
        firstName: 'A',
        lastName: 'B',
      },
    });

    await runSeed();

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: customer.id } });
    expect(stored).toMatchObject({ role: Role.ADMIN, passwordHash: 'existing-hash' });
  });
});

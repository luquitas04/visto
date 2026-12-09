import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync } from 'node:fs';
import { PrismaClient } from '../generated/prisma/client.js';
import { seedCatalog } from './seed-catalog.js';

async function run(): Promise<void> {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Missing environment variable DATABASE_URL');
  }
  const threshold = Number(process.env.LOW_STOCK_THRESHOLD);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
  try {
    await seedCatalog({
      prisma,
      lowStockThreshold: Number.isInteger(threshold) && threshold >= 0 ? threshold : undefined,
    });
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((error: unknown) => {
  new Logger('Seed').error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

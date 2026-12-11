import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { existsSync } from 'node:fs';
import { PrismaClient } from '../generated/prisma/client.js';
import { seedAdmin } from './seed-admin.js';

async function run(): Promise<void> {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Missing environment variable DATABASE_URL');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
  try {
    await seedAdmin(
      {
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
        firstName: process.env.ADMIN_FIRST_NAME,
        lastName: process.env.ADMIN_LAST_NAME,
      },
      {
        prisma,
        hashPassword: (password) => argon2.hash(password, { type: argon2.argon2id }),
      },
    );
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((error: unknown) => {
  new Logger('Seed').error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

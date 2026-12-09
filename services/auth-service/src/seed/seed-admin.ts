import { Logger } from '@nestjs/common';
import { Role } from '../generated/prisma/client.js';
import type { PrismaClient } from '../generated/prisma/client.js';

export interface AdminSeedConfig {
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
}

export interface SeedDependencies {
  prisma: Pick<PrismaClient, 'user'>;
  hashPassword: (password: string) => Promise<string>;
  logger?: Pick<Logger, 'log'>;
}

const REQUIRED_VARIABLES = {
  email: 'ADMIN_EMAIL',
  password: 'ADMIN_PASSWORD',
  firstName: 'ADMIN_FIRST_NAME',
  lastName: 'ADMIN_LAST_NAME',
} as const;

export function assertAdminSeedConfig(config: AdminSeedConfig): Required<AdminSeedConfig> {
  const missing = Object.entries(REQUIRED_VARIABLES)
    .filter(([key]) => !config[key as keyof AdminSeedConfig]?.trim())
    .map(([, variable]) => variable);
  if (missing.length > 0) {
    throw new Error(`Missing environment variables for the admin seed: ${missing.join(', ')}`);
  }
  return config as Required<AdminSeedConfig>;
}

export async function seedAdmin(
  rawConfig: AdminSeedConfig,
  { prisma, hashPassword, logger = new Logger('Seed') }: SeedDependencies,
): Promise<void> {
  const config = assertAdminSeedConfig(rawConfig);
  const email = config.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });

  if (!existing) {
    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(config.password),
        firstName: config.firstName.trim(),
        lastName: config.lastName.trim(),
        role: Role.ADMIN,
      },
    });
    logger.log(`Admin user created: ${email}`);
    return;
  }

  if (existing.role !== Role.ADMIN) {
    await prisma.user.update({ where: { id: existing.id }, data: { role: Role.ADMIN } });
    logger.log(`Existing user promoted to ADMIN: ${email}`);
    return;
  }
  logger.log(`Admin user already exists: ${email}`);
}

import { jest } from '@jest/globals';
import { Role, type User } from '../generated/prisma/client.js';
import { assertAdminSeedConfig, seedAdmin } from './seed-admin.js';

const config = {
  email: ' Admin@Visto.Local ',
  password: 'admin-pass-123',
  firstName: 'Admin',
  lastName: 'Visto',
};

function build(existing: Partial<User> | null) {
  const user = {
    findUnique: jest
      .fn<(args: unknown) => Promise<Partial<User> | null>>()
      .mockResolvedValue(existing),
    create: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({}),
    update: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({}),
  };
  const hashPassword = jest.fn<(password: string) => Promise<string>>().mockResolvedValue('hashed');
  const logger = { log: jest.fn() };
  const dependencies = { prisma: { user } as never, hashPassword, logger };
  return { user, hashPassword, logger, dependencies };
}

describe('seedAdmin', () => {
  it('creates the admin with a hashed password when missing', async () => {
    const { user, dependencies, logger } = build(null);
    await seedAdmin(config, dependencies);
    expect(user.findUnique).toHaveBeenCalledWith({ where: { email: 'admin@visto.local' } });
    expect(user.create).toHaveBeenCalledWith({
      data: {
        email: 'admin@visto.local',
        passwordHash: 'hashed',
        firstName: 'Admin',
        lastName: 'Visto',
        role: Role.ADMIN,
      },
    });
    expect(logger.log).toHaveBeenCalledTimes(1);
  });

  it('promotes an existing non-admin user without touching the password', async () => {
    const { user, dependencies, hashPassword } = build({ id: 'u1', role: Role.CUSTOMER });
    await seedAdmin(config, dependencies);
    expect(user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { role: Role.ADMIN } });
    expect(user.create).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it('does nothing when the admin already exists', async () => {
    const { user, dependencies, logger } = build({ id: 'u1', role: Role.ADMIN });
    await seedAdmin(config, dependencies);
    expect(user.create).not.toHaveBeenCalled();
    expect(user.update).not.toHaveBeenCalled();
    expect(logger.log).toHaveBeenCalledTimes(1);
  });

  it('fails clearly when variables are missing', async () => {
    const { dependencies } = build(null);
    await expect(seedAdmin({ email: 'a@b.c' }, dependencies)).rejects.toThrow(
      /ADMIN_PASSWORD, ADMIN_FIRST_NAME, ADMIN_LAST_NAME/,
    );
  });

  it('treats blank values as missing', () => {
    expect(() => assertAdminSeedConfig({ ...config, password: '   ' })).toThrow(/ADMIN_PASSWORD/);
  });
});

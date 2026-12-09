import { jest } from '@jest/globals';
import { Role as ContractRole } from '@visto/contracts';
import { Role, type User } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from './users.service.js';

const createdAt = new Date('2026-01-01T10:00:00.000Z');
const updatedAt = new Date('2026-01-02T10:00:00.000Z');

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'ana@visto.test',
    passwordHash: 'secret-hash',
    firstName: 'Ana',
    lastName: 'Perez',
    role: Role.CUSTOMER,
    createdAt,
    updatedAt,
    ...overrides,
  };
}

function buildService() {
  const user = {
    findUnique: jest.fn<(args: unknown) => Promise<User | null>>(),
    create: jest.fn<(args: unknown) => Promise<User>>(),
    update: jest.fn<(args: unknown) => Promise<User>>(),
  };
  const service = new UsersService({ user } as unknown as PrismaService);
  return { service, user };
}

describe('UsersService', () => {
  it('normalizes the email when looking up by email', async () => {
    const { service, user } = buildService();
    user.findUnique.mockResolvedValue(null);
    await service.findByEmail('  Ana@Visto.TEST ');
    expect(user.findUnique).toHaveBeenCalledWith({ where: { email: 'ana@visto.test' } });
  });

  it('creates a CUSTOMER with normalized email and trimmed names', async () => {
    const { service, user } = buildService();
    user.create.mockResolvedValue(buildUser());
    await service.create({
      email: ' Ana@Visto.test ',
      passwordHash: 'hash',
      firstName: ' Ana ',
      lastName: ' Perez ',
    });
    expect(user.create).toHaveBeenCalledWith({
      data: {
        email: 'ana@visto.test',
        passwordHash: 'hash',
        firstName: 'Ana',
        lastName: 'Perez',
        role: Role.CUSTOMER,
      },
    });
  });

  it('returns null when the email violates the unique constraint', async () => {
    const { service, user } = buildService();
    user.create.mockRejectedValue({ code: 'P2002' });
    await expect(
      service.create({ email: 'a@b.c', passwordHash: 'h', firstName: 'A', lastName: 'B' }),
    ).resolves.toBeNull();
  });

  it('rethrows unexpected creation errors', async () => {
    const { service, user } = buildService();
    const failure = new Error('db down');
    user.create.mockRejectedValue(failure);
    await expect(
      service.create({ email: 'a@b.c', passwordHash: 'h', firstName: 'A', lastName: 'B' }),
    ).rejects.toBe(failure);
  });

  it('maps a user to a profile without the password hash', () => {
    const { service } = buildService();
    const profile = service.toProfile(buildUser({ role: Role.ADMIN }));
    expect(profile).toEqual({
      id: 'user-1',
      email: 'ana@visto.test',
      firstName: 'Ana',
      lastName: 'Perez',
      role: ContractRole.ADMIN,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
    });
    expect(profile).not.toHaveProperty('passwordHash');
  });

  it('returns the profile of an existing user', async () => {
    const { service, user } = buildService();
    user.findUnique.mockResolvedValue(buildUser());
    await expect(service.getProfile('user-1')).resolves.toMatchObject({ id: 'user-1' });
  });

  it('throws 404 when the profile does not exist', async () => {
    const { service, user } = buildService();
    user.findUnique.mockResolvedValue(null);
    await expect(service.getProfile('missing')).rejects.toMatchObject({
      error: { statusCode: 404, message: 'Usuario no encontrado.' },
    });
  });

  it('updates only the trimmed names', async () => {
    const { service, user } = buildService();
    user.findUnique.mockResolvedValue(buildUser());
    user.update.mockResolvedValue(buildUser({ firstName: 'Maria' }));
    const profile = await service.updateProfile('user-1', { firstName: '  Maria  ' });
    expect(user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { firstName: 'Maria', lastName: undefined },
    });
    expect(profile.firstName).toBe('Maria');
  });

  it('throws 404 when updating a missing user', async () => {
    const { service, user } = buildService();
    user.findUnique.mockResolvedValue(null);
    await expect(service.updateProfile('missing', { firstName: 'X' })).rejects.toMatchObject({
      error: { statusCode: 404 },
    });
    expect(user.update).not.toHaveBeenCalled();
  });
});

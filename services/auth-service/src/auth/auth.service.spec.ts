import { jest } from '@jest/globals';
import type { AuthTokens, MessageMeta, UserProfile } from '@visto/contracts';
import { Role, type User } from '../generated/prisma/client.js';
import type { TokenService } from '../tokens/token.service.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const user = {
  id: 'user-1',
  email: 'ana@visto.test',
  passwordHash: 'stored-hash',
  role: Role.CUSTOMER,
} as User;
const profile = { id: 'user-1', email: 'ana@visto.test' } as UserProfile;
const tokens: AuthTokens = {
  accessToken: 'jwt',
  refreshToken: 'refresh',
  accessTokenExpiresIn: 900,
};
const meta: MessageMeta = { correlationId: 'c-1', userId: 'user-1' };

function buildService() {
  const usersService = {
    findByEmail: jest.fn<(email: string) => Promise<User | null>>(),
    create: jest.fn<(input: unknown) => Promise<User | null>>(),
    toProfile: jest.fn<(user: User) => UserProfile>().mockReturnValue(profile),
    getProfile: jest.fn<(id: string) => Promise<UserProfile>>().mockResolvedValue(profile),
    updateProfile: jest
      .fn<(id: string, payload: unknown) => Promise<UserProfile>>()
      .mockResolvedValue(profile),
  };
  const tokenService = {
    issueForLogin: jest.fn<(user: User) => Promise<AuthTokens>>().mockResolvedValue(tokens),
    rotate: jest.fn<(token: string) => Promise<{ user: User; tokens: AuthTokens }>>(),
    revoke: jest
      .fn<(token: string, userId: string) => Promise<void>>()
      .mockResolvedValue(undefined),
  };
  const passwordService = {
    hash: jest.fn<(password: string) => Promise<string>>().mockResolvedValue('new-hash'),
    verify: jest.fn<(hash: string, password: string) => Promise<boolean>>(),
    verifyAgainstDummy: jest.fn<(password: string) => Promise<void>>().mockResolvedValue(undefined),
  };
  const service = new AuthService(
    usersService as unknown as UsersService,
    tokenService as unknown as TokenService,
    passwordService,
  );
  return { service, usersService, tokenService, passwordService };
}

const registerPayload = {
  email: 'Ana@Visto.test',
  password: 'password-1',
  firstName: 'Ana',
  lastName: 'Perez',
};

describe('AuthService', () => {
  describe('register', () => {
    it('creates the user, hashes the password and returns a logged-in result', async () => {
      const { service, usersService, tokenService, passwordService } = buildService();
      usersService.findByEmail.mockResolvedValue(null);
      usersService.create.mockResolvedValue(user);

      await expect(service.register(registerPayload)).resolves.toEqual({ user: profile, tokens });
      expect(passwordService.hash).toHaveBeenCalledWith('password-1');
      expect(usersService.create).toHaveBeenCalledWith({
        email: 'Ana@Visto.test',
        passwordHash: 'new-hash',
        firstName: 'Ana',
        lastName: 'Perez',
      });
      expect(tokenService.issueForLogin).toHaveBeenCalledWith(user);
    });

    it('throws 409 when the email already exists', async () => {
      const { service, usersService, passwordService } = buildService();
      usersService.findByEmail.mockResolvedValue(user);
      await expect(service.register(registerPayload)).rejects.toMatchObject({
        error: { statusCode: 409, message: 'Ya existe una cuenta con ese email.' },
      });
      expect(passwordService.hash).not.toHaveBeenCalled();
    });

    it('throws 409 when a concurrent registration wins the unique constraint', async () => {
      const { service, usersService, tokenService } = buildService();
      usersService.findByEmail.mockResolvedValue(null);
      usersService.create.mockResolvedValue(null);
      await expect(service.register(registerPayload)).rejects.toMatchObject({
        error: { statusCode: 409 },
      });
      expect(tokenService.issueForLogin).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('returns the auth result with a new token family on valid credentials', async () => {
      const { service, usersService, tokenService, passwordService } = buildService();
      usersService.findByEmail.mockResolvedValue(user);
      passwordService.verify.mockResolvedValue(true);

      await expect(service.login({ email: 'ana@visto.test', password: 'pw' })).resolves.toEqual({
        user: profile,
        tokens,
      });
      expect(passwordService.verify).toHaveBeenCalledWith('stored-hash', 'pw');
      expect(tokenService.issueForLogin).toHaveBeenCalledWith(user);
      expect(passwordService.verifyAgainstDummy).not.toHaveBeenCalled();
    });

    it('throws 401 on a wrong password', async () => {
      const { service, usersService, tokenService, passwordService } = buildService();
      usersService.findByEmail.mockResolvedValue(user);
      passwordService.verify.mockResolvedValue(false);
      await expect(
        service.login({ email: 'ana@visto.test', password: 'bad' }),
      ).rejects.toMatchObject({
        error: { statusCode: 401, message: 'Email o contraseña incorrectos.' },
      });
      expect(tokenService.issueForLogin).not.toHaveBeenCalled();
    });

    it('throws the same 401 for an unknown email and still runs a dummy verify', async () => {
      const { service, usersService, passwordService } = buildService();
      usersService.findByEmail.mockResolvedValue(null);
      await expect(service.login({ email: 'x@visto.test', password: 'pw' })).rejects.toMatchObject({
        error: { statusCode: 401, message: 'Email o contraseña incorrectos.' },
      });
      expect(passwordService.verifyAgainstDummy).toHaveBeenCalledWith('pw');
      expect(passwordService.verify).not.toHaveBeenCalled();
    });
  });

  it('refresh returns the rotated tokens with the current profile', async () => {
    const { service, tokenService } = buildService();
    tokenService.rotate.mockResolvedValue({ user, tokens });
    await expect(service.refresh({ refreshToken: 'raw' })).resolves.toEqual({
      user: profile,
      tokens,
    });
    expect(tokenService.rotate).toHaveBeenCalledWith('raw');
  });

  describe('logout', () => {
    it('revokes the token for the authenticated user and returns null', async () => {
      const { service, tokenService } = buildService();
      await expect(service.logout(meta, { refreshToken: 'raw' })).resolves.toBeNull();
      expect(tokenService.revoke).toHaveBeenCalledWith('raw', 'user-1');
    });

    it('throws 401 without meta.userId', async () => {
      const { service, tokenService } = buildService();
      await expect(
        service.logout({ correlationId: 'c-1' }, { refreshToken: 'raw' }),
      ).rejects.toMatchObject({
        error: { statusCode: 401, message: 'Sesión inválida o vencida.' },
      });
      expect(tokenService.revoke).not.toHaveBeenCalled();
    });
  });

  describe('profile', () => {
    it('gets the profile of meta.userId', async () => {
      const { service, usersService } = buildService();
      await expect(service.getProfile(meta)).resolves.toBe(profile);
      expect(usersService.getProfile).toHaveBeenCalledWith('user-1');
    });

    it('updates the profile of meta.userId', async () => {
      const { service, usersService } = buildService();
      await expect(service.updateProfile(meta, { firstName: 'Maria' })).resolves.toBe(profile);
      expect(usersService.updateProfile).toHaveBeenCalledWith('user-1', { firstName: 'Maria' });
    });

    it('requires meta.userId for both operations', async () => {
      const { service } = buildService();
      const anonymous = { correlationId: 'c-1' };
      await expect(service.getProfile(anonymous)).rejects.toMatchObject({
        error: { statusCode: 401 },
      });
      await expect(service.updateProfile(anonymous, {})).rejects.toMatchObject({
        error: { statusCode: 401 },
      });
    });
  });
});

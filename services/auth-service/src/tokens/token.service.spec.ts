import { jest } from '@jest/globals';
import type { JwtService } from '@nestjs/jwt';
import { Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Role, type User } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_MS, TokenService } from './token.service.js';

const user = {
  id: 'user-1',
  email: 'ana@visto.test',
  role: Role.CUSTOMER,
} as User;

const anyDate: unknown = expect.any(Date);

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

interface StoredToken {
  id: string;
  userId: string;
  familyId: string;
  revokedAt: Date | null;
  expiresAt: Date;
  user: User;
}

function buildStoredToken(overrides: Partial<StoredToken> = {}): StoredToken {
  return {
    id: 'token-1',
    userId: user.id,
    familyId: 'family-1',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user,
    ...overrides,
  };
}

function buildService() {
  const refreshToken = {
    create: jest.fn<(args: { data: Record<string, unknown> }) => Promise<{ id: string }>>(),
    findUnique: jest.fn<(args: unknown) => Promise<StoredToken | null>>(),
    updateMany: jest.fn<(args: unknown) => Promise<{ count: number }>>(),
    update: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  refreshToken.create.mockResolvedValue({ id: 'token-2' });
  refreshToken.updateMany.mockResolvedValue({ count: 1 });
  const prisma = {
    refreshToken,
    $transaction: jest.fn((callback: (tx: unknown) => Promise<unknown>) =>
      callback({ refreshToken }),
    ),
  };
  const jwtService = { signAsync: jest.fn<(claims: unknown) => Promise<string>>() };
  jwtService.signAsync.mockResolvedValue('signed-jwt');
  const service = new TokenService(
    prisma as unknown as PrismaService,
    jwtService as unknown as JwtService,
  );
  return { service, refreshToken, jwtService };
}

describe('TokenService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('generates distinct opaque base64url refresh tokens', () => {
    const { service } = buildService();
    const first = service.generateRefreshToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(service.generateRefreshToken()).not.toBe(first);
  });

  it('hashes refresh tokens with SHA-256 hex', () => {
    const { service } = buildService();
    expect(service.hashRefreshToken('abc')).toBe(sha256('abc'));
  });

  it('signs the access token with exactly sub, email and role', async () => {
    const { service, jwtService } = buildService();
    await expect(service.signAccessToken(user)).resolves.toBe('signed-jwt');
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 'user-1',
      email: 'ana@visto.test',
      role: 'CUSTOMER',
    });
  });

  it('issues login tokens in a new family storing only the hash', async () => {
    const { service, refreshToken } = buildService();
    const tokens = await service.issueForLogin(user);
    expect(tokens.accessToken).toBe('signed-jwt');
    expect(tokens.accessTokenExpiresIn).toBe(ACCESS_TOKEN_TTL_SECONDS);
    const { data } = refreshToken.create.mock.calls[0]![0];
    expect(data.tokenHash).toBe(sha256(tokens.refreshToken));
    expect(JSON.stringify(data)).not.toContain(tokens.refreshToken);
    expect(data.familyId).toEqual(expect.any(String));
    const ttl = (data.expiresAt as Date).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(REFRESH_TOKEN_TTL_MS - 5_000);
    expect(ttl).toBeLessThanOrEqual(REFRESH_TOKEN_TTL_MS);
  });

  describe('rotate', () => {
    it('revokes the old token, creates the new one in the same family and links them', async () => {
      const { service, refreshToken } = buildService();
      refreshToken.findUnique.mockResolvedValue(buildStoredToken());
      const result = await service.rotate('raw-token');

      expect(refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: sha256('raw-token') },
        include: { user: true },
      });
      expect(refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'token-1', revokedAt: null },
        data: { revokedAt: anyDate },
      });
      const { data } = refreshToken.create.mock.calls[0]![0];
      expect(data).toMatchObject({ userId: 'user-1', familyId: 'family-1' });
      expect(data.tokenHash).toBe(sha256(result.tokens.refreshToken));
      expect(refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'token-1' },
        data: { replacedById: 'token-2' },
      });
      expect(result.user).toBe(user);
      expect(result.tokens.refreshToken).not.toBe('raw-token');
    });

    it('rejects an unknown token', async () => {
      const { service, refreshToken } = buildService();
      refreshToken.findUnique.mockResolvedValue(null);
      await expect(service.rotate('nope')).rejects.toMatchObject({
        error: { statusCode: 401, message: 'Sesión inválida o vencida.' },
      });
      expect(refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('rejects an expired token without revoking the family', async () => {
      const { service, refreshToken } = buildService();
      refreshToken.findUnique.mockResolvedValue(
        buildStoredToken({ expiresAt: new Date(Date.now() - 1) }),
      );
      await expect(service.rotate('old')).rejects.toMatchObject({ error: { statusCode: 401 } });
      expect(refreshToken.updateMany).not.toHaveBeenCalled();
      expect(refreshToken.create).not.toHaveBeenCalled();
    });

    it('revokes the whole family and logs a warning when a revoked token is reused', async () => {
      const { service, refreshToken } = buildService();
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      refreshToken.findUnique.mockResolvedValue(buildStoredToken({ revokedAt: new Date() }));

      await expect(service.rotate('reused-raw-token')).rejects.toMatchObject({
        error: { statusCode: 401, message: 'Sesión inválida o vencida.' },
      });
      expect(refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'family-1', revokedAt: null },
        data: { revokedAt: anyDate },
      });
      expect(refreshToken.create).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        { userId: 'user-1', familyId: 'family-1' },
        expect.any(String),
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain('reused-raw-token');
    });

    it('treats a lost concurrent revocation as reuse', async () => {
      const { service, refreshToken } = buildService();
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      refreshToken.findUnique.mockResolvedValue(buildStoredToken());
      refreshToken.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.rotate('raced')).rejects.toMatchObject({ error: { statusCode: 401 } });
      expect(refreshToken.create).not.toHaveBeenCalled();
      expect(refreshToken.updateMany).toHaveBeenLastCalledWith({
        where: { familyId: 'family-1', revokedAt: null },
        data: { revokedAt: anyDate },
      });
    });
  });

  it('revokes only an active token owned by the user', async () => {
    const { service, refreshToken } = buildService();
    await service.revoke('raw', 'user-1');
    expect(refreshToken.updateMany).toHaveBeenCalledWith({
      where: { tokenHash: sha256('raw'), userId: 'user-1', revokedAt: null },
      data: { revokedAt: anyDate },
    });
  });
});

import {
  AUTH_PATTERNS,
  type AccessTokenClaims,
  type AuthResult,
  Role,
  type UserProfile,
} from '@visto/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { createTestApp, type TestApp } from './support/test-app.js';

const PASSWORD = 'correct-horse-battery';
const REGISTER_PAYLOAD = {
  email: 'ana@example.com',
  password: PASSWORD,
  firstName: 'Ana',
  lastName: 'Lopez',
};
const QUEUE_SETTLE_TIMEOUT_MS = 20000;
const QUEUE_POLL_INTERVAL_MS = 500;

function decodeClaims(token: string): AccessTokenClaims {
  const payload = token.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as AccessTokenClaims;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

describe('auth-service (integration)', () => {
  let testApp: TestApp;

  const register = (overrides: Partial<typeof REGISTER_PAYLOAD> = {}): Promise<AuthResult> =>
    testApp.send<AuthResult>(AUTH_PATTERNS.REGISTER, { ...REGISTER_PAYLOAD, ...overrides });

  const findToken = (rawToken: string) =>
    testApp.prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: sha256(rawToken) } });

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.resetData();
  });

  afterAll(async () => {
    await testApp.close();
  });

  describe('register', () => {
    it('returns a signed access token, a refresh token and stores only hashes', async () => {
      const result = await register();

      expect(result.user).toMatchObject({
        email: 'ana@example.com',
        firstName: 'Ana',
        lastName: 'Lopez',
        role: Role.CUSTOMER,
      });
      expect(decodeClaims(result.tokens.accessToken)).toMatchObject({
        sub: result.user.id,
        email: 'ana@example.com',
        role: Role.CUSTOMER,
      });
      expect(result.tokens.refreshToken).toEqual(expect.any(String));

      const storedTokens = await testApp.prisma.refreshToken.findMany();
      expect(storedTokens).toHaveLength(1);
      expect(storedTokens[0]?.tokenHash).toBe(sha256(result.tokens.refreshToken));
      expect(storedTokens[0]?.tokenHash).not.toBe(result.tokens.refreshToken);

      const user = await testApp.prisma.user.findUniqueOrThrow({ where: { id: result.user.id } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(PASSWORD);
    });

    it('rejects the same email in a different case with 409', async () => {
      await register();

      const error = await testApp.sendExpectingError(AUTH_PATTERNS.REGISTER, {
        ...REGISTER_PAYLOAD,
        email: 'ANA@Example.COM',
      });

      expect(error.statusCode).toBe(409);
      expect(await testApp.prisma.user.count()).toBe(1);
    });

    it('lets exactly one of two concurrent registers win', async () => {
      const outcomes = await Promise.allSettled([register(), register()]);

      const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 });
      expect(await testApp.prisma.user.count()).toBe(1);
    });
  });

  describe('login', () => {
    it('returns tokens for valid credentials', async () => {
      const registered = await register();

      const result = await testApp.send<AuthResult>(AUTH_PATTERNS.LOGIN, {
        email: 'ANA@example.com',
        password: PASSWORD,
      });

      expect(result.user.id).toBe(registered.user.id);
      expect(result.tokens.refreshToken).not.toBe(registered.tokens.refreshToken);
      expect(await testApp.prisma.refreshToken.count()).toBe(2);
    });

    it('answers 401 with the same message for a wrong password and an unknown email', async () => {
      await register();

      const wrongPassword = await testApp.sendExpectingError(AUTH_PATTERNS.LOGIN, {
        email: 'ana@example.com',
        password: 'wrong-password-123',
      });
      const unknownEmail = await testApp.sendExpectingError(AUTH_PATTERNS.LOGIN, {
        email: 'nobody@example.com',
        password: PASSWORD,
      });

      expect(wrongPassword.statusCode).toBe(401);
      expect(unknownEmail.statusCode).toBe(401);
      expect(unknownEmail.message).toBe(wrongPassword.message);
    });
  });

  describe('refresh', () => {
    it('rotates the token inside the same family and links the old one', async () => {
      const first = await register();

      const second = await testApp.send<AuthResult>(AUTH_PATTERNS.REFRESH, {
        refreshToken: first.tokens.refreshToken,
      });

      expect(second.tokens.refreshToken).not.toBe(first.tokens.refreshToken);
      const oldToken = await findToken(first.tokens.refreshToken);
      const newToken = await findToken(second.tokens.refreshToken);
      expect(oldToken.revokedAt).not.toBeNull();
      expect(oldToken.replacedById).toBe(newToken.id);
      expect(newToken.familyId).toBe(oldToken.familyId);
      expect(newToken.revokedAt).toBeNull();
    });

    it('revokes the whole family when a rotated token is reused', async () => {
      const first = await register();
      const second = await testApp.send<AuthResult>(AUTH_PATTERNS.REFRESH, {
        refreshToken: first.tokens.refreshToken,
      });

      const error = await testApp.sendExpectingError(AUTH_PATTERNS.REFRESH, {
        refreshToken: first.tokens.refreshToken,
      });

      expect(error.statusCode).toBe(401);
      const newToken = await findToken(second.tokens.refreshToken);
      expect(newToken.revokedAt).not.toBeNull();
      const family = await testApp.prisma.refreshToken.findMany({
        where: { familyId: newToken.familyId },
      });
      expect(family.every((token) => token.revokedAt !== null)).toBe(true);
    });

    it('lets at most one of two concurrent refreshes succeed', async () => {
      const first = await register();
      const refresh = () =>
        testApp.send<AuthResult>(AUTH_PATTERNS.REFRESH, {
          refreshToken: first.tokens.refreshToken,
        });

      const outcomes = await Promise.allSettled([refresh(), refresh()]);

      const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      expect(fulfilled.length).toBeLessThanOrEqual(1);
      outcomes
        .filter((outcome) => outcome.status === 'rejected')
        .forEach((outcome) => expect(outcome.reason).toMatchObject({ statusCode: 401 }));
    });

    it('rejects an expired refresh token with 401', async () => {
      const first = await register();
      await testApp.prisma.refreshToken.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const error = await testApp.sendExpectingError(AUTH_PATTERNS.REFRESH, {
        refreshToken: first.tokens.refreshToken,
      });

      expect(error.statusCode).toBe(401);
    });

    it('rejects an unknown refresh token with 401', async () => {
      const error = await testApp.sendExpectingError(AUTH_PATTERNS.REFRESH, {
        refreshToken: 'not-a-real-token',
      });

      expect(error.statusCode).toBe(401);
    });
  });

  describe('logout', () => {
    it('revokes the token and stays idempotent', async () => {
      const registered = await register();
      const meta = { userId: registered.user.id };
      const data = { refreshToken: registered.tokens.refreshToken };

      const firstResult = await testApp.send<null>(AUTH_PATTERNS.LOGOUT, data, meta);
      const revokedAt = (await findToken(data.refreshToken)).revokedAt;
      const secondResult = await testApp.send<null>(AUTH_PATTERNS.LOGOUT, data, meta);

      expect(firstResult).toBeNull();
      expect(secondResult).toBeNull();
      expect(revokedAt).not.toBeNull();
      expect((await findToken(data.refreshToken)).revokedAt).toEqual(revokedAt);
    });

    it('does not revoke a token that belongs to another user', async () => {
      const registered = await register();

      const result = await testApp.send<null>(
        AUTH_PATTERNS.LOGOUT,
        { refreshToken: registered.tokens.refreshToken },
        { userId: randomUUID() },
      );

      expect(result).toBeNull();
      expect((await findToken(registered.tokens.refreshToken)).revokedAt).toBeNull();
    });

    it('answers 401 without a user id', async () => {
      const error = await testApp.sendExpectingError(AUTH_PATTERNS.LOGOUT, {
        refreshToken: 'whatever',
      });

      expect(error.statusCode).toBe(401);
    });
  });

  describe('profile', () => {
    it('returns the profile of the user in meta', async () => {
      const registered = await register();

      const profile = await testApp.send<UserProfile>(AUTH_PATTERNS.GET_PROFILE, undefined, {
        userId: registered.user.id,
      });

      expect(profile).toEqual(registered.user);
    });

    it('persists trimmed names on update', async () => {
      const registered = await register();

      const profile = await testApp.send<UserProfile>(
        AUTH_PATTERNS.UPDATE_PROFILE,
        { firstName: '  Maria  ', lastName: '  Gomez ' },
        { userId: registered.user.id },
      );

      expect(profile).toMatchObject({ firstName: 'Maria', lastName: 'Gomez' });
      const stored = await testApp.prisma.user.findUniqueOrThrow({
        where: { id: registered.user.id },
      });
      expect(stored).toMatchObject({ firstName: 'Maria', lastName: 'Gomez' });
    });

    it.each([AUTH_PATTERNS.GET_PROFILE, AUTH_PATTERNS.UPDATE_PROFILE])(
      '%s answers 401 without a user id',
      async (pattern) => {
        const error = await testApp.sendExpectingError(pattern, { firstName: 'X' });

        expect(error.statusCode).toBe(401);
      },
    );

    it.each([AUTH_PATTERNS.GET_PROFILE, AUTH_PATTERNS.UPDATE_PROFILE])(
      '%s answers 404 for an unknown user id',
      async (pattern) => {
        const error = await testApp.sendExpectingError(
          pattern,
          { firstName: 'X' },
          { userId: randomUUID() },
        );

        expect(error.statusCode).toBe(404);
      },
    );
  });

  describe('message acknowledgement', () => {
    it('leaves no ready or unacknowledged messages after errors and unknown patterns', async () => {
      await testApp.sendExpectingError(AUTH_PATTERNS.LOGIN, {
        email: 'nobody@example.com',
        password: PASSWORD,
      });
      await Promise.race([
        testApp.send('auth.does-not-exist', {}).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);

      const deadline = Date.now() + QUEUE_SETTLE_TIMEOUT_MS;
      let stats = await testApp.getQueueStats();
      while ((stats.messages > 0 || stats.unacknowledged > 0) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, QUEUE_POLL_INTERVAL_MS));
        stats = await testApp.getQueueStats();
      }

      expect(stats).toEqual({ messages: 0, unacknowledged: 0 });
    });
  });
});

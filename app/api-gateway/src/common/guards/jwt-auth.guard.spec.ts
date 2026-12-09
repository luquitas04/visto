import { jest } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@visto/contracts';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { INVALID_SESSION_MESSAGE, JwtAuthGuard } from './jwt-auth.guard.js';

const SECRET = 'local-dev-access-secret-change-me-0123456789';

function buildContext(request: Partial<Request>): ExecutionContext {
  return {
    getHandler: () => buildContext,
    getClass: () => JwtAuthGuard,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const jwtService = new JwtService();
  const config = { get: () => SECRET } as unknown as ConfigService<never, true>;
  let reflector: Reflector;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    guard = new JwtAuthGuard(reflector, jwtService, config);
  });

  const sign = (claims: object, options: { secret?: string; expiresIn?: number } = {}) =>
    jwtService.signAsync(claims, {
      secret: options.secret ?? SECRET,
      algorithm: 'HS256',
      expiresIn: options.expiresIn ?? 60,
    });

  const validClaims = { sub: 'user-1', email: 'ana@example.com', role: Role.CUSTOMER };

  it('lets a public route pass without a token', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => key === IS_PUBLIC_KEY);
    await expect(guard.canActivate(buildContext({ headers: {} }))).resolves.toBe(true);
  });

  it('rejects a missing authorization header', async () => {
    await expect(guard.canActivate(buildContext({ headers: {} }))).rejects.toThrow(
      INVALID_SESSION_MESSAGE,
    );
  });

  it('rejects a malformed authorization header', async () => {
    const request = { headers: { authorization: 'Basic abc' } };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(INVALID_SESSION_MESSAGE);
  });

  it('rejects a bearer header without token', async () => {
    const request = { headers: { authorization: 'Bearer  ' } };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(INVALID_SESSION_MESSAGE);
  });

  it('rejects a token with a bad signature', async () => {
    const token = await sign(validClaims, { secret: 'another-secret-another-secret-123456' });
    const request = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(INVALID_SESSION_MESSAGE);
  });

  it('rejects an expired token', async () => {
    const token = await jwtService.signAsync(
      { ...validClaims, exp: Math.floor(Date.now() / 1000) - 60 },
      { secret: SECRET, algorithm: 'HS256' },
    );
    const request = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(INVALID_SESSION_MESSAGE);
  });

  it.each([
    ['missing sub', { email: 'a@b.c', role: Role.CUSTOMER }],
    ['missing email', { sub: 'u1', role: Role.CUSTOMER }],
    ['unknown role', { sub: 'u1', email: 'a@b.c', role: 'ROOT' }],
    ['non string sub', { sub: 12, email: 'a@b.c', role: Role.CUSTOMER }],
  ])('rejects bad claims (%s)', async (_name, claims) => {
    const token = await sign(claims);
    const request = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(buildContext(request))).rejects.toThrow(INVALID_SESSION_MESSAGE);
  });

  it('sets req.user for a valid token', async () => {
    const token = await sign(validClaims);
    const request: Partial<Request> = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(buildContext(request))).resolves.toBe(true);
    expect(request.user).toEqual({
      userId: 'user-1',
      email: 'ana@example.com',
      role: Role.CUSTOMER,
    });
  });
});

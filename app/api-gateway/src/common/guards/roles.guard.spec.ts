import { jest } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@visto/contracts';
import type { AuthenticatedUser } from '../authenticated-user.js';
import { FORBIDDEN_MESSAGE, RolesGuard } from './roles.guard.js';

function buildContext(user?: AuthenticatedUser): ExecutionContext {
  return {
    getHandler: () => buildContext,
    getClass: () => RolesGuard,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);
  const customer: AuthenticatedUser = { userId: 'u1', email: 'a@b.c', role: Role.CUSTOMER };
  const admin: AuthenticatedUser = { userId: 'u2', email: 'x@y.z', role: Role.ADMIN };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('passes when there is no roles metadata', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(buildContext(customer))).toBe(true);
  });

  it('rejects a customer on an admin route', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    expect(() => guard.canActivate(buildContext(customer))).toThrow(FORBIDDEN_MESSAGE);
  });

  it('rejects when there is no user', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    expect(() => guard.canActivate(buildContext())).toThrow(FORBIDDEN_MESSAGE);
  });

  it('passes an admin on an admin route', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.ADMIN]);
    expect(guard.canActivate(buildContext(admin))).toBe(true);
  });
});

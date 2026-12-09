import { jest } from '@jest/globals';
import { AUTH_PATTERNS, type RpcMessage } from '@visto/contracts';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

const meta = { correlationId: 'c-1', userId: 'user-1' };

function buildController() {
  const authService = {
    register: jest.fn<(data: unknown) => Promise<unknown>>(),
    login: jest.fn<(data: unknown) => Promise<unknown>>(),
    refresh: jest.fn<(data: unknown) => Promise<unknown>>(),
    logout: jest.fn<(meta: unknown, data: unknown) => Promise<unknown>>(),
    getProfile: jest.fn<(meta: unknown) => Promise<unknown>>(),
    updateProfile: jest.fn<(meta: unknown, data: unknown) => Promise<unknown>>(),
  };
  return { controller: new AuthController(authService as unknown as AuthService), authService };
}

function message<T>(data: T): RpcMessage<T> {
  return { meta, data };
}

describe('AuthController', () => {
  it('delegates register', async () => {
    const { controller, authService } = buildController();
    const data = { email: 'a@b.c', password: 'p', firstName: 'A', lastName: 'B' };
    authService.register.mockResolvedValue('result');
    await expect(controller.register(message(data))).resolves.toBe('result');
    expect(authService.register).toHaveBeenCalledWith(data);
  });

  it('delegates login', async () => {
    const { controller, authService } = buildController();
    const data = { email: 'a@b.c', password: 'p' };
    await controller.login(message(data));
    expect(authService.login).toHaveBeenCalledWith(data);
  });

  it('delegates refresh', async () => {
    const { controller, authService } = buildController();
    await controller.refresh(message({ refreshToken: 'r' }));
    expect(authService.refresh).toHaveBeenCalledWith({ refreshToken: 'r' });
  });

  it('delegates logout with meta', async () => {
    const { controller, authService } = buildController();
    await controller.logout(message({ refreshToken: 'r' }));
    expect(authService.logout).toHaveBeenCalledWith(meta, { refreshToken: 'r' });
  });

  it('delegates get profile with meta', async () => {
    const { controller, authService } = buildController();
    await controller.getProfile(message(undefined));
    expect(authService.getProfile).toHaveBeenCalledWith(meta);
  });

  it('delegates update profile with meta', async () => {
    const { controller, authService } = buildController();
    await controller.updateProfile(message({ firstName: 'N' }));
    expect(authService.updateProfile).toHaveBeenCalledWith(meta, { firstName: 'N' });
  });

  it('registers every auth pattern', () => {
    const handlers = [
      'register',
      'login',
      'refresh',
      'logout',
      'getProfile',
      'updateProfile',
    ] as const;
    const patterns = handlers.map(
      (handler) =>
        Reflect.getMetadata(
          'microservices:pattern',
          Object.getOwnPropertyDescriptor(AuthController.prototype, handler)?.value as object,
        ) as unknown[],
    );
    expect(patterns.flat()).toEqual([
      AUTH_PATTERNS.REGISTER,
      AUTH_PATTERNS.LOGIN,
      AUTH_PATTERNS.REFRESH,
      AUTH_PATTERNS.LOGOUT,
      AUTH_PATTERNS.GET_PROFILE,
      AUTH_PATTERNS.UPDATE_PROFILE,
    ]);
  });
});

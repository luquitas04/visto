import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import { AUTH_PATTERNS, type MessageMeta, QUEUES } from '@visto/contracts';
import { RpcClient } from '../rpc/rpc-client.service.js';

const meta: MessageMeta = { correlationId: 'corr-1' };

describe('AuthController', () => {
  const send = jest.fn<RpcClient['send']>();
  let controller: InstanceType<typeof import('./auth.controller.js').AuthController>;

  beforeAll(async () => {
    const { AuthController } = await import('./auth.controller.js');
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: RpcClient, useValue: { send } }],
    }).compile();
    controller = moduleRef.get(AuthController);
  });

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ ok: true });
  });

  it('register calls AUTH REGISTER', async () => {
    const dto = { email: 'a@b.c', password: 'secret123', firstName: 'Ana', lastName: 'G' };
    await expect(controller.register(dto, meta)).resolves.toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.REGISTER, dto, meta);
  });

  it('login calls AUTH LOGIN', async () => {
    const dto = { email: 'a@b.c', password: 'x' };
    await controller.login(dto, meta);
    expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.LOGIN, dto, meta);
  });

  it('refresh calls AUTH REFRESH', async () => {
    const dto = { refreshToken: 'rt' };
    await controller.refresh(dto, meta);
    expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.REFRESH, dto, meta);
  });

  it('logout calls AUTH LOGOUT and returns nothing', async () => {
    const dto = { refreshToken: 'rt' };
    await expect(controller.logout(dto, meta)).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.LOGOUT, dto, meta);
  });
});

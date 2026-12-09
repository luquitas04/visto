import { jest } from '@jest/globals';
import { AUTH_PATTERNS, type MessageMeta, QUEUES, Role } from '@visto/contracts';
import type { RpcClient } from '../rpc/rpc-client.service.js';
import { UsersController } from './users.controller.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };

describe('UsersController', () => {
  const send = jest.fn<RpcClient['send']>();
  const controller = new UsersController({ send } as unknown as RpcClient);

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ id: 'u1' });
  });

  it('getProfile calls AUTH GET_PROFILE with empty data', async () => {
    await expect(controller.getProfile(meta)).resolves.toEqual({ id: 'u1' });
    expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.GET_PROFILE, {}, meta);
  });

  it('updateProfile calls AUTH UPDATE_PROFILE', async () => {
    const dto = { firstName: 'Ana' };
    await controller.updateProfile(dto, meta);
    expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.UPDATE_PROFILE, dto, meta);
  });
});

import { jest } from '@jest/globals';
import { OrderStatus, Role, type RpcMessage } from '@visto/contracts';
import type { OrderCreationService } from './order-creation.service.js';
import { OrdersController } from './orders.controller.js';
import type { OrdersService } from './orders.service.js';

const meta = { correlationId: 'corr-1', userId: 'u1', role: Role.ADMIN };

function message<T>(data: T): RpcMessage<T> {
  return { meta, data };
}

describe('OrdersController', () => {
  const create = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve('created'));
  const listMine = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve('mine'));
  const getMine = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve('one'));
  const listAll = jest.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve('all'));
  const updateStatus = jest.fn<(...args: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve('updated'),
  );
  const controller = new OrdersController(
    { create } as unknown as OrderCreationService,
    { listMine, getMine, listAll, updateStatus } as unknown as OrdersService,
  );

  it('delegates create', async () => {
    await expect(controller.create(message({}))).resolves.toBe('created');
    expect(create).toHaveBeenCalledWith(meta);
  });

  it('delegates listMine', async () => {
    const data = { page: 1, pageSize: 10 };
    await expect(controller.listMine(message(data))).resolves.toBe('mine');
    expect(listMine).toHaveBeenCalledWith(meta, data);
  });

  it('delegates getMine', async () => {
    const data = { id: 'o1' };
    await expect(controller.getMine(message(data))).resolves.toBe('one');
    expect(getMine).toHaveBeenCalledWith(meta, data);
  });

  it('delegates listAll', async () => {
    const data = { page: 1, pageSize: 10 };
    await expect(controller.listAll(message(data))).resolves.toBe('all');
    expect(listAll).toHaveBeenCalledWith(meta, data);
  });

  it('delegates updateStatus', async () => {
    const data = { id: 'o1', status: OrderStatus.SHIPPED as const };
    await expect(controller.updateStatus(message(data))).resolves.toBe('updated');
    expect(updateStatus).toHaveBeenCalledWith(meta, data);
  });
});

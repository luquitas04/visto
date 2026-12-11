import { jest } from '@jest/globals';
import { type MessageMeta, ORDER_PATTERNS, OrderStatus, QUEUES, Role } from '@visto/contracts';
import { ROLES_KEY } from '../common/decorators/roles.decorator.js';
import type { RpcClient } from '../rpc/rpc-client.service.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminListOrdersQueryDto } from './dto/admin-list-orders-query.dto.js';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto.js';
import { OrdersController } from './orders.controller.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const id = '3f1c2a4e-7b1d-4c55-9a0e-1b2c3d4e5f60';
const result = { ok: true };

describe('OrdersController', () => {
  const send = jest.fn<RpcClient['send']>();
  const controller = new OrdersController({ send } as unknown as RpcClient);

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue(result);
  });

  it('requires the CUSTOMER role', () => {
    expect(Reflect.getMetadata(ROLES_KEY, OrdersController)).toEqual([Role.CUSTOMER]);
  });

  it('create calls ORDER CREATE with an empty payload', async () => {
    await expect(controller.create(meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(QUEUES.ORDER, ORDER_PATTERNS.CREATE, {}, meta);
  });

  it('list calls ORDER LIST_MINE with pagination', async () => {
    const query = Object.assign(new ListOrdersQueryDto(), { page: 2, pageSize: 10 });
    await controller.list(query, meta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.ORDER,
      ORDER_PATTERNS.LIST_MINE,
      { page: 2, pageSize: 10 },
      meta,
    );
  });

  it('get calls ORDER GET_MINE with the id', async () => {
    await controller.get(id, meta);
    expect(send).toHaveBeenCalledWith(QUEUES.ORDER, ORDER_PATTERNS.GET_MINE, { id }, meta);
  });
});

describe('AdminOrdersController', () => {
  const send = jest.fn<RpcClient['send']>();
  const controller = new AdminOrdersController({ send } as unknown as RpcClient);
  const adminMeta: MessageMeta = { correlationId: 'corr-2', userId: 'a1', role: Role.ADMIN };

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue(result);
  });

  it('requires the ADMIN role', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminOrdersController)).toEqual([Role.ADMIN]);
  });

  it('list calls ORDER LIST_ALL with filters', async () => {
    const query = Object.assign(new AdminListOrdersQueryDto(), {
      page: 1,
      pageSize: 20,
      status: OrderStatus.PAID,
      userId: id,
    });
    await controller.list(query, adminMeta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.ORDER,
      ORDER_PATTERNS.LIST_ALL,
      { page: 1, pageSize: 20, status: OrderStatus.PAID, userId: id },
      adminMeta,
    );
  });

  it('list omits absent filters', async () => {
    await controller.list(new AdminListOrdersQueryDto(), adminMeta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.ORDER,
      ORDER_PATTERNS.LIST_ALL,
      { page: 1, pageSize: 20 },
      adminMeta,
    );
  });

  it('updateStatus calls ORDER UPDATE_STATUS', async () => {
    await controller.updateStatus(id, { status: OrderStatus.SHIPPED }, adminMeta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.ORDER,
      ORDER_PATTERNS.UPDATE_STATUS,
      { id, status: OrderStatus.SHIPPED },
      adminMeta,
    );
  });
});

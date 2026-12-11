import { jest } from '@jest/globals';
import { CART_PATTERNS, type MessageMeta, QUEUES, Role } from '@visto/contracts';
import { ROLES_KEY } from '../common/decorators/roles.decorator.js';
import type { RpcClient } from '../rpc/rpc-client.service.js';
import { CartController } from './cart.controller.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const variantId = '3f1c2a4e-7b1d-4c55-9a0e-1b2c3d4e5f60';
const view = { items: [], itemCount: 0, subtotal: 0, hasUnavailableItems: false };

describe('CartController', () => {
  const send = jest.fn<RpcClient['send']>();
  const controller = new CartController({ send } as unknown as RpcClient);

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue(view);
  });

  it('requires the CUSTOMER role', () => {
    expect(Reflect.getMetadata(ROLES_KEY, CartController)).toEqual([Role.CUSTOMER]);
  });

  it('getCart calls CART GET', async () => {
    await expect(controller.getCart(meta)).resolves.toEqual(view);
    expect(send).toHaveBeenCalledWith(QUEUES.CART, CART_PATTERNS.GET, {}, meta);
  });

  it('addItem calls CART ADD_ITEM', async () => {
    await controller.addItem({ variantId, quantity: 2 }, meta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.CART,
      CART_PATTERNS.ADD_ITEM,
      { variantId, quantity: 2 },
      meta,
    );
  });

  it('updateItem calls CART UPDATE_ITEM with the param variantId', async () => {
    await controller.updateItem(variantId, { quantity: 3 }, meta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.CART,
      CART_PATTERNS.UPDATE_ITEM,
      { variantId, quantity: 3 },
      meta,
    );
  });

  it('removeItem calls CART REMOVE_ITEM', async () => {
    await controller.removeItem(variantId, meta);
    expect(send).toHaveBeenCalledWith(QUEUES.CART, CART_PATTERNS.REMOVE_ITEM, { variantId }, meta);
  });

  it('clearCart calls CART CLEAR', async () => {
    await controller.clearCart(meta);
    expect(send).toHaveBeenCalledWith(QUEUES.CART, CART_PATTERNS.CLEAR, {}, meta);
  });
});

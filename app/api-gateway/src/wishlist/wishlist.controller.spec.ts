import { jest } from '@jest/globals';
import { CART_PATTERNS, type MessageMeta, QUEUES, Role } from '@visto/contracts';
import { ROLES_KEY } from '../common/decorators/roles.decorator.js';
import type { RpcClient } from '../rpc/rpc-client.service.js';
import { WishlistController } from './wishlist.controller.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const productId = '3f1c2a4e-7b1d-4c55-9a0e-1b2c3d4e5f60';
const view = { items: [] };

describe('WishlistController', () => {
  const send = jest.fn<RpcClient['send']>();
  const controller = new WishlistController({ send } as unknown as RpcClient);

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue(view);
  });

  it('requires the CUSTOMER role', () => {
    expect(Reflect.getMetadata(ROLES_KEY, WishlistController)).toEqual([Role.CUSTOMER]);
  });

  it('getWishlist calls CART GET_WISHLIST', async () => {
    await expect(controller.getWishlist(meta)).resolves.toEqual(view);
    expect(send).toHaveBeenCalledWith(QUEUES.CART, CART_PATTERNS.GET_WISHLIST, {}, meta);
  });

  it('addItem calls CART ADD_WISHLIST_ITEM', async () => {
    await controller.addItem({ productId }, meta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.CART,
      CART_PATTERNS.ADD_WISHLIST_ITEM,
      { productId },
      meta,
    );
  });

  it('removeItem calls CART REMOVE_WISHLIST_ITEM', async () => {
    await controller.removeItem(productId, meta);
    expect(send).toHaveBeenCalledWith(
      QUEUES.CART,
      CART_PATTERNS.REMOVE_WISHLIST_ITEM,
      { productId },
      meta,
    );
  });
});

import { jest } from '@jest/globals';
import { Role, type MessageMeta, type RpcMessage } from '@visto/contracts';
import { WishlistController } from './wishlist.controller.js';
import type { WishlistService } from './wishlist.service.js';

const meta: MessageMeta = { correlationId: 'c-1', userId: 'u1', role: Role.CUSTOMER };

function message<T>(data: T): RpcMessage<T> {
  return { meta, data };
}

function buildController() {
  const wishlistService = {
    get: jest.fn<(meta: unknown) => Promise<unknown>>(),
    addItem: jest.fn<(data: unknown, meta: unknown) => Promise<unknown>>(),
    removeItem: jest.fn<(data: unknown, meta: unknown) => Promise<unknown>>(),
  };
  return {
    controller: new WishlistController(wishlistService as unknown as WishlistService),
    wishlistService,
  };
}

describe('WishlistController', () => {
  it('delegates get with the meta', async () => {
    const { controller, wishlistService } = buildController();
    wishlistService.get.mockResolvedValue('view');
    await expect(controller.get(message({}))).resolves.toBe('view');
    expect(wishlistService.get).toHaveBeenCalledWith(meta);
  });

  it('delegates addItem with data and meta', async () => {
    const { controller, wishlistService } = buildController();
    wishlistService.addItem.mockResolvedValue('view');
    await expect(controller.addItem(message({ productId: 'p1' }))).resolves.toBe('view');
    expect(wishlistService.addItem).toHaveBeenCalledWith({ productId: 'p1' }, meta);
  });

  it('delegates removeItem with data and meta', async () => {
    const { controller, wishlistService } = buildController();
    wishlistService.removeItem.mockResolvedValue('view');
    await expect(controller.removeItem(message({ productId: 'p1' }))).resolves.toBe('view');
    expect(wishlistService.removeItem).toHaveBeenCalledWith({ productId: 'p1' }, meta);
  });
});

import { jest } from '@jest/globals';
import { Role, type CartView, type MessageMeta } from '@visto/contracts';
import { CartController } from './cart.controller.js';
import type { CartService } from './cart.service.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };
const view: CartView = { items: [], itemCount: 0, subtotal: 0, hasUnavailableItems: false };

describe('CartController', () => {
  it('delegates each pattern to the service with meta and data', async () => {
    const getCart = jest.fn<CartService['getCart']>().mockResolvedValue(view);
    const addItem = jest.fn<CartService['addItem']>().mockResolvedValue(view);
    const updateItem = jest.fn<CartService['updateItem']>().mockResolvedValue(view);
    const removeItem = jest.fn<CartService['removeItem']>().mockResolvedValue(view);
    const clear = jest.fn<CartService['clear']>().mockResolvedValue(view);
    const controller = new CartController({
      getCart,
      addItem,
      updateItem,
      removeItem,
      clear,
    } as unknown as CartService);

    await expect(controller.getCart({ meta, data: {} })).resolves.toBe(view);
    await controller.addItem({ meta, data: { variantId: 'v1', quantity: 1 } });
    await controller.updateItem({ meta, data: { variantId: 'v1', quantity: 2 } });
    await controller.removeItem({ meta, data: { variantId: 'v1' } });
    await controller.clear({ meta, data: {} });

    expect(getCart).toHaveBeenCalledWith(meta);
    expect(addItem).toHaveBeenCalledWith(meta, { variantId: 'v1', quantity: 1 });
    expect(updateItem).toHaveBeenCalledWith(meta, { variantId: 'v1', quantity: 2 });
    expect(removeItem).toHaveBeenCalledWith(meta, { variantId: 'v1' });
    expect(clear).toHaveBeenCalledWith(meta);
  });
});

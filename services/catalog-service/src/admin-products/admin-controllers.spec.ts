import { jest } from '@jest/globals';
import { ProductSort, type RpcMessage } from '@visto/contracts';
import { AdminProductsController } from './admin-products.controller.js';
import type { AdminProductsService } from './admin-products.service.js';
import { AdminVariantsController } from './admin-variants.controller.js';
import type { AdminVariantsService } from './admin-variants.service.js';

const meta = { correlationId: 'c-1' };

function message<T>(data: T): RpcMessage<T> {
  return { meta, data };
}

function mockMethods<T extends string>(
  names: T[],
): Record<T, jest.Mock<(...args: unknown[]) => Promise<unknown>>> {
  return Object.fromEntries(
    names.map((name) => [
      name,
      jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(name),
    ]),
  ) as Record<T, jest.Mock<(...args: unknown[]) => Promise<unknown>>>;
}

describe('AdminProductsController', () => {
  it('delegates every handler with the meta and the data', async () => {
    const service = mockMethods(['list', 'get', 'create', 'update', 'remove']);
    const controller = new AdminProductsController(service as unknown as AdminProductsService);
    const list = { page: 1, pageSize: 20, sort: ProductSort.NEWEST };

    await expect(controller.list(message(list))).resolves.toBe('list');
    await expect(controller.get(message({ id: 'p1' }))).resolves.toBe('get');
    await expect(controller.update(message({ id: 'p1', data: {} }))).resolves.toBe('update');
    await expect(controller.remove(message({ id: 'p1' }))).resolves.toBe('remove');
    expect(service.list).toHaveBeenCalledWith(meta, list);
    expect(service.get).toHaveBeenCalledWith(meta, { id: 'p1' });
    expect(service.update).toHaveBeenCalledWith(meta, { id: 'p1', data: {} });
    expect(service.remove).toHaveBeenCalledWith(meta, { id: 'p1' });

    const create = { name: 'N' } as never;
    await expect(controller.create(message(create))).resolves.toBe('create');
    expect(service.create).toHaveBeenCalledWith(meta, create);
  });
});

describe('AdminVariantsController', () => {
  it('delegates every handler with the meta and the data', async () => {
    const service = mockMethods(['create', 'update', 'remove']);
    const controller = new AdminVariantsController(service as unknown as AdminVariantsService);
    const ids = { productId: 'p1', variantId: 'v1' };

    await expect(controller.create(message({ productId: 'p1', data: {} as never }))).resolves.toBe(
      'create',
    );
    await expect(controller.update(message({ ...ids, data: {} }))).resolves.toBe('update');
    await expect(controller.remove(message(ids))).resolves.toBe('remove');
    expect(service.update).toHaveBeenCalledWith(meta, { ...ids, data: {} });
    expect(service.remove).toHaveBeenCalledWith(meta, ids);
  });
});

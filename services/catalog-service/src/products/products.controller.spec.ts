import { jest } from '@jest/globals';
import { ProductSort, type RpcMessage } from '@visto/contracts';
import { ProductsController } from './products.controller.js';
import type { ProductsService } from './products.service.js';

const meta = { correlationId: 'c-1' };

function message<T>(data: T): RpcMessage<T> {
  return { meta, data };
}

function buildController() {
  const productsService = {
    list: jest.fn<(data: unknown) => Promise<unknown>>(),
    getBySlug: jest.fn<(data: unknown) => Promise<unknown>>(),
    getSummaries: jest.fn<(data: unknown) => Promise<unknown>>(),
  };
  return {
    controller: new ProductsController(productsService as unknown as ProductsService),
    productsService,
  };
}

describe('ProductsController', () => {
  it('delegates list with the message data', async () => {
    const { controller, productsService } = buildController();
    const data = { page: 1, pageSize: 20, sort: ProductSort.NEWEST };
    productsService.list.mockResolvedValue('result');

    await expect(controller.list(message(data))).resolves.toBe('result');
    expect(productsService.list).toHaveBeenCalledWith(data);
  });

  it('delegates getBySlug with the message data', async () => {
    const { controller, productsService } = buildController();
    productsService.getBySlug.mockResolvedValue('detail');

    await expect(controller.getBySlug(message({ slug: 'aviator' }))).resolves.toBe('detail');
    expect(productsService.getBySlug).toHaveBeenCalledWith({ slug: 'aviator' });
  });

  it('delegates getSummaries with the message data', async () => {
    const { controller, productsService } = buildController();
    const data = { productIds: ['a'] };
    productsService.getSummaries.mockResolvedValue(['summary']);

    await expect(controller.getSummaries(message(data))).resolves.toEqual(['summary']);
    expect(productsService.getSummaries).toHaveBeenCalledWith(data);
  });
});

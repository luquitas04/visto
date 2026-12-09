import { jest } from '@jest/globals';
import type { RpcMessage } from '@visto/contracts';
import { CollectionsController } from './collections.controller.js';
import type { CollectionsService } from './collections.service.js';

describe('CollectionsController', () => {
  it('delegates getBySlug with the message data', async () => {
    const collectionsService = { getBySlug: jest.fn<(data: unknown) => Promise<unknown>>() };
    collectionsService.getBySlug.mockResolvedValue('collection');
    const controller = new CollectionsController(
      collectionsService as unknown as CollectionsService,
    );
    const message: RpcMessage<{ slug: string }> = {
      meta: { correlationId: 'c-1' },
      data: { slug: 'summer' },
    };

    await expect(controller.getBySlug(message)).resolves.toBe('collection');
    expect(collectionsService.getBySlug).toHaveBeenCalledWith({ slug: 'summer' });
  });
});

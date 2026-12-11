import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { CATALOG_RULES } from '@visto/contracts';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TOO_MANY_ITEMS_MESSAGE } from './stock.constants.js';
import { VariantsAvailabilityService } from './variants-availability.service.js';

interface Row {
  id: string;
  productId: string;
  colorName: string;
  sku: string;
  stock: number;
  images: string[];
  isActive: boolean;
  product: { slug: string; name: string; basePrice: number; isActive: boolean };
}

function buildRow(overrides: Partial<Row> & { id: string }): Row {
  return {
    productId: 'p1',
    colorName: 'Black',
    sku: `SKU-${overrides.id}`,
    stock: 5,
    images: [],
    isActive: true,
    product: { slug: 'aviator', name: 'Aviator', basePrice: 85000, isActive: true },
    ...overrides,
  };
}

function buildService() {
  const findMany = jest.fn<(args: unknown) => Promise<Row[]>>().mockResolvedValue([]);
  const service = new VariantsAvailabilityService({
    productVariant: { findMany },
  } as unknown as PrismaService);
  return { service, findMany };
}

describe('VariantsAvailabilityService.getVariants', () => {
  it('returns an empty list without querying', async () => {
    const { service, findMany } = buildService();

    expect(await service.getVariants({ variantIds: [] })).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('ignores ids that are not uuids and skips the query when none is left', async () => {
    const { service, findMany } = buildService();

    expect(await service.getVariants({ variantIds: ['not-a-uuid', ''] })).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('rejects too many ids with 400', async () => {
    const { service, findMany } = buildService();
    const variantIds = Array.from(
      { length: CATALOG_RULES.MAX_ITEMS_PER_RESERVATION + 1 },
      (_, i) => `v${i}`,
    );

    const error: unknown = await service.getVariants({ variantIds }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RpcException);
    expect((error as RpcException).getError()).toMatchObject({
      statusCode: HttpStatus.BAD_REQUEST,
      message: TOO_MANY_ITEMS_MESSAGE,
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('deduplicates the ids, keeps the requested order and omits missing ones', async () => {
    const { service, findMany } = buildService();
    findMany.mockResolvedValue([
      buildRow({ id: '00000000-0000-4000-8000-00000000000a' }),
      buildRow({ id: '00000000-0000-4000-8000-00000000000b' }),
    ]);

    const result = await service.getVariants({
      variantIds: [
        '00000000-0000-4000-8000-00000000000b',
        '00000000-0000-4000-8000-00000000000c',
        '00000000-0000-4000-8000-00000000000a',
        '00000000-0000-4000-8000-00000000000b',
      ],
    });

    expect(result.map((item) => item.variantId)).toEqual([
      '00000000-0000-4000-8000-00000000000b',
      '00000000-0000-4000-8000-00000000000a',
    ]);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0]?.[0]).toMatchObject({
      where: {
        id: {
          in: [
            '00000000-0000-4000-8000-00000000000b',
            '00000000-0000-4000-8000-00000000000c',
            '00000000-0000-4000-8000-00000000000a',
          ],
        },
      },
    });
  });

  it('maps the product data and the unit price', async () => {
    const { service, findMany } = buildService();
    findMany.mockResolvedValue([
      buildRow({ id: '00000000-0000-4000-8000-00000000000a', stock: 3 }),
    ]);

    expect(
      await service.getVariants({ variantIds: ['00000000-0000-4000-8000-00000000000a'] }),
    ).toEqual([
      {
        variantId: '00000000-0000-4000-8000-00000000000a',
        productId: 'p1',
        productSlug: 'aviator',
        productName: 'Aviator',
        colorName: 'Black',
        sku: 'SKU-00000000-0000-4000-8000-00000000000a',
        imageUrl: null,
        unitPrice: 85000,
        stock: 3,
        isPurchasable: true,
      },
    ]);
  });

  it('uses the first image of the variant as imageUrl', async () => {
    const { service, findMany } = buildService();
    findMany.mockResolvedValue([
      buildRow({
        id: '00000000-0000-4000-8000-00000000000a',
        images: ['https://cdn.visto.test/1.jpg', 'https://cdn.visto.test/2.jpg'],
      }),
    ]);

    const result = await service.getVariants({
      variantIds: ['00000000-0000-4000-8000-00000000000a'],
    });

    expect(result[0]?.imageUrl).toBe('https://cdn.visto.test/1.jpg');
  });

  it('flags inactive and out of stock items as not purchasable', async () => {
    const { service, findMany } = buildService();
    findMany.mockResolvedValue([
      buildRow({ id: '00000000-0000-4000-8000-00000000000d' }),
      buildRow({ id: '00000000-0000-4000-8000-00000000000e', isActive: false }),
      buildRow({
        id: '00000000-0000-4000-8000-00000000000f',
        product: { slug: 's', name: 'n', basePrice: 1, isActive: false },
      }),
      buildRow({ id: '00000000-0000-4000-8000-000000000010', stock: 0 }),
    ]);

    const result = await service.getVariants({
      variantIds: [
        '00000000-0000-4000-8000-00000000000d',
        '00000000-0000-4000-8000-00000000000e',
        '00000000-0000-4000-8000-00000000000f',
        '00000000-0000-4000-8000-000000000010',
      ],
    });

    expect(result.map((item) => item.isPurchasable)).toEqual([true, false, false, false]);
  });
});

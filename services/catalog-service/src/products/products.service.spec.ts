import { jest } from '@jest/globals';
import { CATALOG_RULES, FrameMaterial, FrameShape, FrameSize, ProductSort } from '@visto/contracts';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  PRODUCT_DETAIL_SELECT,
  PRODUCT_SUMMARY_SELECT,
  PRODUCT_SUMMARY_WITH_STATUS_SELECT,
  type ProductDetailRow,
  type ProductSummaryRow,
  type ProductSummaryWithStatusRow,
  VISIBLE_PRODUCT_WHERE,
} from './product.mapper.js';
import {
  PRODUCT_NOT_FOUND_MESSAGE,
  ProductsService,
  TOO_MANY_PRODUCTS_MESSAGE,
  buildProductOrderBy,
  buildProductWhere,
} from './products.service.js';

const BASE_PAYLOAD = { page: 1, pageSize: 20, sort: ProductSort.NEWEST };

function buildSummaryRow(overrides: Partial<ProductSummaryRow> = {}): ProductSummaryRow {
  return {
    id: 'product-1',
    slug: 'aviator-classic',
    name: 'Aviator Classic',
    shape: 'AVIATOR',
    material: 'METAL',
    frameSize: 'M',
    basePrice: 85000,
    variants: [
      {
        id: 'variant-1',
        colorName: 'Black',
        colorHex: '#000000',
        sku: 'SKU-1',
        stock: 2,
        images: ['https://cdn.visto.test/1.jpg'],
        isActive: true,
      },
    ],
    ...overrides,
  };
}

function buildDetailRow(): ProductDetailRow {
  return {
    ...buildSummaryRow(),
    description: 'Lightweight frame.',
    lensWidth: 52,
    bridgeWidth: 18,
    templeLength: 140,
    frameWidth: 135,
    model3dUrl: null,
  };
}

function buildService() {
  const product = {
    findMany: jest.fn<(args: unknown) => Promise<ProductSummaryRow[]>>(),
    count: jest.fn<(args: unknown) => Promise<number>>(),
    findFirst: jest.fn<(args: unknown) => Promise<ProductDetailRow | null>>(),
  };
  const transaction = jest.fn((queries: Promise<unknown>[]) => Promise.all(queries));
  const prisma = { product, $transaction: transaction } as unknown as PrismaService;
  return { service: new ProductsService(prisma), product, transaction };
}

describe('buildProductWhere', () => {
  it('only requires active products with an active variant when there are no filters', () => {
    expect(buildProductWhere(BASE_PAYLOAD)).toEqual({
      isActive: true,
      AND: [{ variants: { some: { isActive: true } } }],
    });
  });

  it('ignores empty filter arrays and an empty search', () => {
    const where = buildProductWhere({
      ...BASE_PAYLOAD,
      shape: [],
      material: [],
      frameSize: [],
      color: [],
      search: '',
    });
    expect(where).toEqual({
      isActive: true,
      AND: [{ variants: { some: { isActive: true } } }],
    });
  });

  it('filters shape, material and frameSize with IN', () => {
    const where = buildProductWhere({
      ...BASE_PAYLOAD,
      shape: [FrameShape.ROUND, FrameShape.OVAL],
      material: [FrameMaterial.TITANIUM],
      frameSize: [FrameSize.S, FrameSize.L],
    });
    expect(where).toMatchObject({
      shape: { in: [FrameShape.ROUND, FrameShape.OVAL] },
      material: { in: [FrameMaterial.TITANIUM] },
      frameSize: { in: [FrameSize.S, FrameSize.L] },
    });
  });

  it('matches colors case-insensitively and exactly among active variants', () => {
    const where = buildProductWhere({ ...BASE_PAYLOAD, color: ['black', 'Tortoise'] });
    expect(where.AND).toEqual([
      { variants: { some: { isActive: true } } },
      {
        variants: {
          some: {
            isActive: true,
            OR: [
              { colorName: { equals: 'black', mode: 'insensitive' } },
              { colorName: { equals: 'Tortoise', mode: 'insensitive' } },
            ],
          },
        },
      },
    ]);
  });

  it('applies an inclusive price range', () => {
    expect(buildProductWhere({ ...BASE_PAYLOAD, minPrice: 1000, maxPrice: 5000 })).toMatchObject({
      basePrice: { gte: 1000, lte: 5000 },
    });
  });

  it('applies only the minimum price', () => {
    const where = buildProductWhere({ ...BASE_PAYLOAD, minPrice: 0 });
    expect(where.basePrice).toEqual({ gte: 0 });
  });

  it('applies only the maximum price', () => {
    const where = buildProductWhere({ ...BASE_PAYLOAD, maxPrice: 9000 });
    expect(where.basePrice).toEqual({ lte: 9000 });
  });

  it('searches name or description with a case-insensitive contains', () => {
    const where = buildProductWhere({ ...BASE_PAYLOAD, search: 'light' });
    expect(where.AND).toContainEqual({
      OR: [
        { name: { contains: 'light', mode: 'insensitive' } },
        { description: { contains: 'light', mode: 'insensitive' } },
      ],
    });
  });
});

describe('buildProductOrderBy', () => {
  it.each([
    [ProductSort.NEWEST, [{ createdAt: 'desc' }, { id: 'asc' }]],
    [ProductSort.PRICE_ASC, [{ basePrice: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }]],
    [ProductSort.PRICE_DESC, [{ basePrice: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]],
    [ProductSort.NAME_ASC, [{ name: 'asc' }, { id: 'asc' }]],
  ])('builds the order for %s with id as final tiebreaker', (sort, expected) => {
    expect(buildProductOrderBy(sort)).toEqual(expected);
  });
});

describe('ProductsService', () => {
  describe('list', () => {
    it('runs findMany and count with the same where inside one transaction', async () => {
      const { service, product, transaction } = buildService();
      product.findMany.mockResolvedValue([buildSummaryRow()]);
      product.count.mockResolvedValue(41);

      const result = await service.list({
        page: 3,
        pageSize: 10,
        sort: ProductSort.PRICE_ASC,
        shape: [FrameShape.AVIATOR],
      });

      const expectedWhere = buildProductWhere({
        page: 3,
        pageSize: 10,
        sort: ProductSort.PRICE_ASC,
        shape: [FrameShape.AVIATOR],
      });
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(product.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        orderBy: buildProductOrderBy(ProductSort.PRICE_ASC),
        skip: 20,
        take: 10,
        select: PRODUCT_SUMMARY_SELECT,
      });
      expect(product.count).toHaveBeenCalledWith({ where: expectedWhere });
      expect(result.meta).toEqual({ page: 3, pageSize: 10, total: 41 });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({ slug: 'aviator-classic', isPurchasable: true });
    });
  });

  describe('getBySlug', () => {
    it('returns the mapped detail of a visible product', async () => {
      const { service, product } = buildService();
      product.findFirst.mockResolvedValue(buildDetailRow());

      const detail = await service.getBySlug({ slug: 'aviator-classic' });

      expect(product.findFirst).toHaveBeenCalledWith({
        where: { ...VISIBLE_PRODUCT_WHERE, slug: 'aviator-classic' },
        select: PRODUCT_DETAIL_SELECT,
      });
      expect(detail.description).toBe('Lightweight frame.');
      expect(detail.variants).toHaveLength(1);
    });

    it('throws 404 when the product is missing, inactive or has no active variants', async () => {
      const { service, product } = buildService();
      product.findFirst.mockResolvedValue(null);

      await expect(service.getBySlug({ slug: 'missing' })).rejects.toMatchObject({
        error: { statusCode: 404, message: PRODUCT_NOT_FOUND_MESSAGE, error: 'Not Found' },
      });
    });
  });
});

const ID_A = '00000000-0000-4000-8000-00000000000a';
const ID_B = '00000000-0000-4000-8000-00000000000b';
const ID_C = '00000000-0000-4000-8000-00000000000c';

function buildStatusRow(
  id: string,
  overrides: Partial<ProductSummaryWithStatusRow> = {},
): ProductSummaryWithStatusRow {
  return { ...buildSummaryRow({ id }), isActive: true, ...overrides };
}

describe('ProductsService.getSummaries', () => {
  it('returns an empty list without querying', async () => {
    const { service, product } = buildService();

    expect(await service.getSummaries({ productIds: [] })).toEqual([]);
    expect(product.findMany).not.toHaveBeenCalled();
  });

  it('ignores ids that are not uuids and skips the query when none is left', async () => {
    const { service, product } = buildService();

    expect(await service.getSummaries({ productIds: ['nope', ''] })).toEqual([]);
    expect(product.findMany).not.toHaveBeenCalled();
  });

  it('rejects too many ids with 400', async () => {
    const { service, product } = buildService();
    const productIds = Array.from(
      { length: CATALOG_RULES.MAX_PRODUCT_SUMMARIES + 1 },
      (_, i) => `p${i}`,
    );

    await expect(service.getSummaries({ productIds })).rejects.toMatchObject({
      error: { statusCode: 400, message: TOO_MANY_PRODUCTS_MESSAGE },
    });
    expect(product.findMany).not.toHaveBeenCalled();
  });

  it('deduplicates, keeps the requested order, omits missing ids and does not filter by activity', async () => {
    const { service, product } = buildService();
    product.findMany.mockResolvedValue([buildStatusRow(ID_A), buildStatusRow(ID_B)]);

    const result = await service.getSummaries({
      productIds: [ID_B, ID_C, ID_A, ID_B, 'invalid'],
    });

    expect(result.map((item) => item.id)).toEqual([ID_B, ID_A]);
    expect(product.findMany).toHaveBeenCalledTimes(1);
    expect(product.findMany).toHaveBeenCalledWith({
      where: { id: { in: [ID_B, ID_C, ID_A] } },
      select: PRODUCT_SUMMARY_WITH_STATUS_SELECT,
    });
  });

  it('returns inactive products as not purchasable', async () => {
    const { service, product } = buildService();
    product.findMany.mockResolvedValue([buildStatusRow(ID_A, { isActive: false })]);

    const result = await service.getSummaries({ productIds: [ID_A] });

    expect(result).toHaveLength(1);
    expect(result[0]?.isPurchasable).toBe(false);
  });

  it('flags active products by stock', async () => {
    const { service, product } = buildService();
    const [variant] = buildSummaryRow().variants;
    product.findMany.mockResolvedValue([
      buildStatusRow(ID_A, { variants: variant ? [{ ...variant, stock: 0 }] : [] }),
      buildStatusRow(ID_B),
    ]);

    const result = await service.getSummaries({ productIds: [ID_A, ID_B] });

    expect(result.map((item) => item.isPurchasable)).toEqual([false, true]);
  });
});

describe('buildProductWhere for admin queries', () => {
  it('does not apply the visibility restriction', () => {
    expect(buildProductWhere(BASE_PAYLOAD, { isPublic: false })).toEqual({ AND: [] });
  });

  it('keeps the shared filters', () => {
    const where = buildProductWhere(
      { ...BASE_PAYLOAD, shape: [FrameShape.ROUND], search: 'ret' },
      { isPublic: false },
    );
    expect(where).toMatchObject({ shape: { in: [FrameShape.ROUND] } });
    expect(where.isActive).toBeUndefined();
    expect(where.AND).toHaveLength(1);
  });
});

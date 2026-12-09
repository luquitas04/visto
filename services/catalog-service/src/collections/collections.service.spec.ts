import { jest } from '@jest/globals';
import { CATALOG_RULES } from '@visto/contracts';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  PRODUCT_SUMMARY_SELECT,
  type ProductSummaryRow,
  VISIBLE_PRODUCT_WHERE,
} from '../products/product.mapper.js';
import { COLLECTION_NOT_FOUND_MESSAGE, CollectionsService } from './collections.service.js';

interface CollectionRow {
  slug: string;
  name: string;
  description: string | null;
  products: { product: ProductSummaryRow }[];
}

function buildProductRow(id: string): ProductSummaryRow {
  return {
    id,
    slug: `slug-${id}`,
    name: `Product ${id}`,
    shape: 'ROUND',
    material: 'ACETATE',
    frameSize: 'S',
    basePrice: 50000,
    variants: [
      {
        id: `variant-${id}`,
        colorName: 'Black',
        colorHex: '#000000',
        sku: `SKU-${id}`,
        stock: 0,
        images: [],
        isActive: true,
      },
    ],
  };
}

function buildService() {
  const collection = { findUnique: jest.fn<(args: unknown) => Promise<CollectionRow | null>>() };
  const service = new CollectionsService({ collection } as unknown as PrismaService);
  return { service, collection };
}

describe('CollectionsService', () => {
  it('queries visible products ordered by position and capped, in a single query', async () => {
    const { service, collection } = buildService();
    collection.findUnique.mockResolvedValue({
      slug: 'summer',
      name: 'Summer',
      description: null,
      products: [{ product: buildProductRow('a') }, { product: buildProductRow('b') }],
    });

    const result = await service.getBySlug({ slug: 'summer' });

    expect(collection.findUnique).toHaveBeenCalledTimes(1);
    expect(collection.findUnique).toHaveBeenCalledWith({
      where: { slug: 'summer' },
      select: {
        slug: true,
        name: true,
        description: true,
        products: {
          where: { product: VISIBLE_PRODUCT_WHERE },
          orderBy: [{ position: 'asc' }, { productId: 'asc' }],
          take: CATALOG_RULES.MAX_COLLECTION_PRODUCTS,
          select: { product: { select: PRODUCT_SUMMARY_SELECT } },
        },
      },
    });
    expect(result.slug).toBe('summer');
    expect(result.description).toBeNull();
    expect(result.products.map((product) => product.id)).toEqual(['a', 'b']);
    expect(result.products[0]?.isPurchasable).toBe(false);
  });

  it('throws 404 when the collection does not exist', async () => {
    const { service, collection } = buildService();
    collection.findUnique.mockResolvedValue(null);

    await expect(service.getBySlug({ slug: 'missing' })).rejects.toMatchObject({
      error: { statusCode: 404, message: COLLECTION_NOT_FOUND_MESSAGE, error: 'Not Found' },
    });
  });
});

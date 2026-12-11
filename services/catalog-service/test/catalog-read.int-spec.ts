import {
  CATALOG_PATTERNS,
  type CollectionDetail,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type ListProductsPayload,
  type Paginated,
  type ProductDetail,
  type ProductSummary,
  ProductSort,
} from '@visto/contracts';
import { createTestApp, type TestApp } from './support/test-app.js';

interface SeedVariant {
  colorName: string;
  colorHex: string;
  stock: number;
  images?: string[];
  isActive?: boolean;
}

interface SeedProduct {
  slug: string;
  name: string;
  description: string;
  shape: FrameShape;
  material: FrameMaterial;
  frameSize: FrameSize;
  basePrice: number;
  createdAt: Date;
  isActive?: boolean;
  variants: SeedVariant[];
}

const SEED_PRODUCTS: SeedProduct[] = [
  {
    slug: 'aviator-gold',
    name: 'Aviator Gold',
    description: 'Lightweight titanium look',
    shape: FrameShape.AVIATOR,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    basePrice: 100000,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    variants: [
      {
        colorName: 'Black',
        colorHex: '#000000',
        stock: 5,
        images: ['https://cdn.visto.test/aviator-black.jpg'],
      },
    ],
  },
  {
    slug: 'round-retro',
    name: 'Round Retro',
    description: 'Vintage round frame',
    shape: FrameShape.ROUND,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.S,
    basePrice: 60000,
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
    variants: [{ colorName: 'Tortoise', colorHex: '#8B5A2B', stock: 0 }],
  },
  {
    slug: 'square-bold',
    name: 'Square Bold',
    description: 'Bold square design',
    shape: FrameShape.SQUARE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.L,
    basePrice: 80000,
    createdAt: new Date('2026-01-03T00:00:00.000Z'),
    variants: [
      { colorName: 'Black', colorHex: '#000000', stock: 3 },
      { colorName: 'Red', colorHex: '#FF0000', stock: 2 },
    ],
  },
  {
    slug: 'cat-eye-glam',
    name: 'Cat Eye Glam',
    description: 'Glamorous winged style',
    shape: FrameShape.CAT_EYE,
    material: FrameMaterial.ACETATE,
    frameSize: FrameSize.M,
    basePrice: 80000,
    createdAt: new Date('2026-01-04T00:00:00.000Z'),
    variants: [{ colorName: 'Blue', colorHex: '#0000FF', stock: 1 }],
  },
  {
    slug: 'oval-slim',
    name: 'Oval Slim',
    description: 'Slim oval style',
    shape: FrameShape.OVAL,
    material: FrameMaterial.TITANIUM,
    frameSize: FrameSize.S,
    basePrice: 40000,
    createdAt: new Date('2026-01-05T00:00:00.000Z'),
    variants: [
      {
        colorName: 'Silver',
        colorHex: '#C0C0C0',
        stock: 4,
        images: ['https://cdn.visto.test/oval-silver.jpg'],
      },
      { colorName: 'Purple', colorHex: '#800080', stock: 9, isActive: false },
    ],
  },
  {
    slug: 'hidden-inactive',
    name: 'Hidden Inactive',
    description: 'Inactive product',
    shape: FrameShape.ROUND,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    basePrice: 70000,
    createdAt: new Date('2026-01-06T00:00:00.000Z'),
    isActive: false,
    variants: [{ colorName: 'Green', colorHex: '#008000', stock: 5 }],
  },
  {
    slug: 'hidden-no-variants',
    name: 'Hidden Without Active Variants',
    description: 'Only inactive variants',
    shape: FrameShape.RECTANGLE,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    basePrice: 70000,
    createdAt: new Date('2026-01-07T00:00:00.000Z'),
    variants: [{ colorName: 'Green', colorHex: '#008000', stock: 5, isActive: false }],
  },
];

const BASE_QUERY: ListProductsPayload = { page: 1, pageSize: 20, sort: ProductSort.NEWEST };

describe('catalog-service read handlers (integration)', () => {
  let testApp: TestApp;
  let skuCounter = 0;

  const seedProduct = async (seed: SeedProduct): Promise<string> => {
    const { variants, ...productData } = seed;
    const product = await testApp.prisma.product.create({
      data: {
        ...productData,
        lensWidth: 52,
        bridgeWidth: 18,
        templeLength: 140,
        frameWidth: 135,
        variants: {
          create: variants.map((variant, index) => ({
            ...variant,
            sku: `SKU-${(skuCounter += 1)}`,
            images: variant.images ?? [],
            createdAt: new Date(seed.createdAt.getTime() + index),
          })),
        },
      },
    });
    return product.id;
  };

  const list = (overrides: Partial<ListProductsPayload> = {}) =>
    testApp.send<Paginated<ProductSummary>>(CATALOG_PATTERNS.LIST_PRODUCTS, {
      ...BASE_QUERY,
      ...overrides,
    });

  const listSlugs = async (overrides: Partial<ListProductsPayload> = {}): Promise<string[]> => {
    const result = await list(overrides);
    return result.data.map((product) => product.slug);
  };

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.resetData();
    skuCounter = 0;
    for (const seed of SEED_PRODUCTS) {
      await seedProduct(seed);
    }
  });

  afterAll(async () => {
    await testApp.close();
  });

  describe('visibility', () => {
    it('hides inactive products and products without active variants', async () => {
      const result = await list();

      expect(result.meta.total).toBe(5);
      const slugs = result.data.map((product) => product.slug);
      expect(slugs).not.toContain('hidden-inactive');
      expect(slugs).not.toContain('hidden-no-variants');
    });

    it('never exposes inactive variants in colors or filters', async () => {
      const result = await list();
      const oval = result.data.find((product) => product.slug === 'oval-slim');

      expect(oval?.colors).toEqual([{ colorName: 'Silver', colorHex: '#C0C0C0' }]);
      expect(await listSlugs({ color: ['purple'] })).toEqual([]);
      expect(await listSlugs({ color: ['green'] })).toEqual([]);
    });

    it('shows an out-of-stock product as not purchasable', async () => {
      const result = await list();
      const byslug = new Map(result.data.map((product) => [product.slug, product]));

      expect(byslug.get('round-retro')?.isPurchasable).toBe(false);
      expect(byslug.get('aviator-gold')?.isPurchasable).toBe(true);
    });

    it('maps thumbnail and colors of a summary', async () => {
      const result = await list({ search: 'aviator' });

      expect(result.data).toEqual([
        {
          id: result.data[0]?.id,
          slug: 'aviator-gold',
          name: 'Aviator Gold',
          shape: FrameShape.AVIATOR,
          material: FrameMaterial.METAL,
          frameSize: FrameSize.M,
          basePrice: 100000,
          thumbnailUrl: 'https://cdn.visto.test/aviator-black.jpg',
          colors: [{ colorName: 'Black', colorHex: '#000000' }],
          isPurchasable: true,
        },
      ]);
    });
  });

  describe('filters', () => {
    it('filters by shape', async () => {
      expect(await listSlugs({ shape: [FrameShape.ROUND, FrameShape.OVAL] })).toEqual([
        'oval-slim',
        'round-retro',
      ]);
    });

    it('filters by material', async () => {
      expect(await listSlugs({ material: [FrameMaterial.METAL] })).toEqual(['aviator-gold']);
      expect(await listSlugs({ material: [FrameMaterial.METAL, FrameMaterial.TITANIUM] })).toEqual([
        'oval-slim',
        'aviator-gold',
      ]);
    });

    it('filters by frame size', async () => {
      expect(await listSlugs({ frameSize: [FrameSize.S] })).toEqual(['oval-slim', 'round-retro']);
      expect(await listSlugs({ frameSize: [FrameSize.M, FrameSize.L] })).toEqual([
        'cat-eye-glam',
        'square-bold',
        'aviator-gold',
      ]);
    });

    it('filters by several colors, case-insensitive', async () => {
      expect(await listSlugs({ color: ['BLACK', 'rEd'] })).toEqual(['square-bold', 'aviator-gold']);
      expect(await listSlugs({ color: ['blue', 'silver'] })).toEqual(['oval-slim', 'cat-eye-glam']);
    });

    it('matches colors exactly, not by substring', async () => {
      expect(await listSlugs({ color: ['blac'] })).toEqual([]);
      expect(await listSlugs({ color: ['lack'] })).toEqual([]);
    });

    it('applies the price range inclusively', async () => {
      expect(await listSlugs({ minPrice: 60000, maxPrice: 80000 })).toEqual([
        'cat-eye-glam',
        'square-bold',
        'round-retro',
      ]);
      expect(await listSlugs({ minPrice: 100000 })).toEqual(['aviator-gold']);
      expect(await listSlugs({ maxPrice: 40000 })).toEqual(['oval-slim']);
    });

    it('searches the name, case-insensitive', async () => {
      expect(await listSlugs({ search: 'CAT EYE' })).toEqual(['cat-eye-glam']);
    });

    it('searches the description', async () => {
      expect(await listSlugs({ search: 'vintage' })).toEqual(['round-retro']);
      expect(await listSlugs({ search: 'TITANIUM look' })).toEqual(['aviator-gold']);
    });

    it('combines the filters with AND', async () => {
      expect(
        await listSlugs({
          shape: [FrameShape.SQUARE, FrameShape.CAT_EYE],
          color: ['blue'],
          minPrice: 70000,
          search: 'style',
        }),
      ).toEqual(['cat-eye-glam']);
      expect(await listSlugs({ shape: [FrameShape.SQUARE], color: ['blue'] })).toEqual([]);
    });
  });

  describe('sort and pagination', () => {
    it('sorts by newest', async () => {
      expect(await listSlugs({ sort: ProductSort.NEWEST })).toEqual([
        'oval-slim',
        'cat-eye-glam',
        'square-bold',
        'round-retro',
        'aviator-gold',
      ]);
    });

    it('sorts by price ascending, breaking ties by newest', async () => {
      expect(await listSlugs({ sort: ProductSort.PRICE_ASC })).toEqual([
        'oval-slim',
        'round-retro',
        'cat-eye-glam',
        'square-bold',
        'aviator-gold',
      ]);
    });

    it('sorts by price descending, breaking ties by newest', async () => {
      expect(await listSlugs({ sort: ProductSort.PRICE_DESC })).toEqual([
        'aviator-gold',
        'cat-eye-glam',
        'square-bold',
        'round-retro',
        'oval-slim',
      ]);
    });

    it('sorts by name ascending', async () => {
      expect(await listSlugs({ sort: ProductSort.NAME_ASC })).toEqual([
        'aviator-gold',
        'cat-eye-glam',
        'oval-slim',
        'round-retro',
        'square-bold',
      ]);
    });

    it('paginates with stable pages and a total independent of the page', async () => {
      const first = await list({ pageSize: 2, page: 1, sort: ProductSort.PRICE_ASC });
      const second = await list({ pageSize: 2, page: 2, sort: ProductSort.PRICE_ASC });
      const third = await list({ pageSize: 2, page: 3, sort: ProductSort.PRICE_ASC });
      const beyond = await list({ pageSize: 2, page: 4, sort: ProductSort.PRICE_ASC });

      expect(first.meta).toEqual({ page: 1, pageSize: 2, total: 5 });
      expect(second.meta).toEqual({ page: 2, pageSize: 2, total: 5 });
      expect(third.meta).toEqual({ page: 3, pageSize: 2, total: 5 });
      expect(beyond).toEqual({ data: [], meta: { page: 4, pageSize: 2, total: 5 } });
      const slugs = [...first.data, ...second.data, ...third.data].map((product) => product.slug);
      expect(slugs).toEqual([
        'oval-slim',
        'round-retro',
        'cat-eye-glam',
        'square-bold',
        'aviator-gold',
      ]);
    });

    it('reports the filtered total', async () => {
      const result = await list({ pageSize: 1, material: [FrameMaterial.ACETATE] });

      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({ page: 1, pageSize: 1, total: 3 });
    });
  });

  describe('get product', () => {
    it('returns the detail with only the active variants and no stock numbers', async () => {
      const detail = await testApp.send<ProductDetail>(CATALOG_PATTERNS.GET_PRODUCT, {
        slug: 'oval-slim',
      });

      expect(detail).toMatchObject({
        slug: 'oval-slim',
        description: 'Slim oval style',
        lensWidth: 52,
        bridgeWidth: 18,
        templeLength: 140,
        frameWidth: 135,
        model3dUrl: null,
        thumbnailUrl: 'https://cdn.visto.test/oval-silver.jpg',
        isPurchasable: true,
      });
      expect(detail.variants).toEqual([
        {
          id: detail.variants[0]?.id,
          colorName: 'Silver',
          colorHex: '#C0C0C0',
          sku: detail.variants[0]?.sku,
          images: ['https://cdn.visto.test/oval-silver.jpg'],
          isPurchasable: true,
        },
      ]);
      expect(JSON.stringify(detail)).not.toContain('stock');
    });

    it('returns an out-of-stock variant as not purchasable', async () => {
      const detail = await testApp.send<ProductDetail>(CATALOG_PATTERNS.GET_PRODUCT, {
        slug: 'round-retro',
      });

      expect(detail.isPurchasable).toBe(false);
      expect(detail.variants.map((variant) => variant.isPurchasable)).toEqual([false]);
    });

    it.each(['missing-slug', 'hidden-inactive', 'hidden-no-variants'])(
      'answers 404 for %s',
      async (slug) => {
        const error = await testApp.sendExpectingError(CATALOG_PATTERNS.GET_PRODUCT, { slug });

        expect(error).toEqual({
          statusCode: 404,
          message: 'Producto no encontrado.',
          error: 'Not Found',
        });
      },
    );
  });

  describe('get collection', () => {
    const slugToId = async (slug: string): Promise<string> =>
      (await testApp.prisma.product.findUniqueOrThrow({ where: { slug } })).id;

    it('returns the visible products ordered by position', async () => {
      const collection = await testApp.prisma.collection.create({
        data: { slug: 'summer', name: 'Summer', description: 'Sunny picks' },
      });
      const positions: [string, number][] = [
        ['oval-slim', 1],
        ['hidden-inactive', 2],
        ['cat-eye-glam', 3],
        ['hidden-no-variants', 4],
        ['aviator-gold', 5],
        ['round-retro', 6],
      ];
      for (const [slug, position] of positions) {
        await testApp.prisma.collectionProduct.create({
          data: { collectionId: collection.id, productId: await slugToId(slug), position },
        });
      }

      const result = await testApp.send<CollectionDetail>(CATALOG_PATTERNS.GET_COLLECTION, {
        slug: 'summer',
      });

      expect(result).toMatchObject({
        slug: 'summer',
        name: 'Summer',
        description: 'Sunny picks',
      });
      expect(result.products.map((product) => product.slug)).toEqual([
        'oval-slim',
        'cat-eye-glam',
        'aviator-gold',
        'round-retro',
      ]);
      expect(result.products[3]?.isPurchasable).toBe(false);
    });

    it('returns an empty product list for a collection without visible products', async () => {
      await testApp.prisma.collection.create({ data: { slug: 'empty', name: 'Empty' } });

      const result = await testApp.send<CollectionDetail>(CATALOG_PATTERNS.GET_COLLECTION, {
        slug: 'empty',
      });

      expect(result).toEqual({ slug: 'empty', name: 'Empty', description: null, products: [] });
    });

    it('answers 404 for an unknown collection', async () => {
      const error = await testApp.sendExpectingError(CATALOG_PATTERNS.GET_COLLECTION, {
        slug: 'unknown',
      });

      expect(error).toEqual({
        statusCode: 404,
        message: 'Colección no encontrada.',
        error: 'Not Found',
      });
    });
  });
});

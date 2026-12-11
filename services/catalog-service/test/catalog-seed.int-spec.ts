import {
  CATALOG_PATTERNS,
  type CollectionDetail,
  type ListProductsPayload,
  type Paginated,
  type ProductSummary,
  ProductSort,
} from '@visto/contracts';
import { SEED_COLLECTIONS, SEED_PRODUCTS } from '../src/seed/catalog-seed.data.js';
import { seedCatalog } from '../src/seed/seed-catalog.js';
import { createTestApp, type TestApp } from './support/test-app.js';

const SEED_VARIANT_COUNT = SEED_PRODUCTS.reduce(
  (total, product) => total + product.variants.length,
  0,
);

describe('catalog seed (integration)', () => {
  let testApp: TestApp;

  const runSeed = () => seedCatalog({ prisma: testApp.prisma, logger: { log: () => undefined } });

  const getMembers = async (slug: string): Promise<string[]> => {
    const rows = await testApp.prisma.collectionProduct.findMany({
      where: { collection: { slug } },
      orderBy: { position: 'asc' },
      select: { position: true, product: { select: { slug: true } } },
    });
    expect(rows.map((row) => row.position)).toEqual(rows.map((_row, index) => index + 1));
    return rows.map((row) => row.product.slug);
  };

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.resetData();
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('creates everything on the first run and nothing on the second', async () => {
    const first = await runSeed();
    const second = await runSeed();

    expect(first).toEqual({ productsCreated: 20, productsSkipped: 0, collectionsUpserted: 3 });
    expect(second).toEqual({ productsCreated: 0, productsSkipped: 20, collectionsUpserted: 3 });
    expect(await testApp.prisma.product.count()).toBe(20);
    expect(await testApp.prisma.productVariant.count()).toBe(SEED_VARIANT_COUNT);
    expect(await testApp.prisma.collection.count()).toBe(3);
  });

  it('flags the low-stock alert as already sent for low and empty variants', async () => {
    await runSeed();

    const variants = await testApp.prisma.productVariant.findMany();
    expect(variants.length).toBe(SEED_VARIANT_COUNT);
    for (const variant of variants) {
      expect(variant.isLowStockAlertSent).toBe(variant.stock <= 10);
    }
  });

  it('keeps admin changes to existing products on the second run', async () => {
    await runSeed();
    const product = await testApp.prisma.product.findUniqueOrThrow({
      where: { slug: 'aurora' },
      include: { variants: { orderBy: { sku: 'asc' } } },
    });
    const variant = product.variants[0];
    await testApp.prisma.product.update({
      where: { id: product.id },
      data: { name: 'Aurora editada', basePrice: 111111 },
    });
    await testApp.prisma.productVariant.update({
      where: { id: variant?.id },
      data: { stock: 7 },
    });

    await runSeed();

    const after = await testApp.prisma.product.findUniqueOrThrow({
      where: { slug: 'aurora' },
      include: { variants: { orderBy: { sku: 'asc' } } },
    });
    expect(after.name).toBe('Aurora editada');
    expect(after.basePrice).toBe(111111);
    expect(after.variants).toHaveLength(product.variants.length);
    expect(after.variants[0]?.stock).toBe(7);
  });

  it('recreates only the missing products on a later run', async () => {
    await runSeed();
    const costa = await testApp.prisma.product.findUniqueOrThrow({ where: { slug: 'costa' } });
    await testApp.prisma.productVariant.deleteMany({ where: { productId: costa.id } });
    await testApp.prisma.product.delete({ where: { id: costa.id } });

    const summary = await runSeed();

    expect(summary.productsCreated).toBe(1);
    expect(await testApp.prisma.product.count()).toBe(20);
  });

  it('loads the collections with the expected sizes and order', async () => {
    await runSeed();
    await runSeed();

    for (const collection of SEED_COLLECTIONS) {
      expect(await getMembers(collection.slug)).toEqual(collection.productSlugs);
    }
    expect(await getMembers('destacados')).toHaveLength(8);
    expect(await getMembers('novedades')).toHaveLength(6);
    expect(await getMembers('titanio')).toHaveLength(6);
  });

  it('replaces the memberships of a collection edited after the first run', async () => {
    await runSeed();
    await testApp.prisma.collection.update({
      where: { slug: 'novedades' },
      data: { name: 'Editada' },
    });
    await testApp.prisma.collectionProduct.deleteMany({
      where: { collection: { slug: 'novedades' } },
    });

    await runSeed();

    expect(await getMembers('novedades')).toEqual(
      SEED_COLLECTIONS.find((collection) => collection.slug === 'novedades')?.productSlugs,
    );
    const collection = await testApp.prisma.collection.findUniqueOrThrow({
      where: { slug: 'novedades' },
    });
    expect(collection.name).toBe('Novedades');
  });

  it('lists 20 public products and shows the sold-out one as not purchasable', async () => {
    await runSeed();
    const query: ListProductsPayload = { page: 1, pageSize: 50, sort: ProductSort.NAME_ASC };

    const result = await testApp.send<Paginated<ProductSummary>>(
      CATALOG_PATTERNS.LIST_PRODUCTS,
      query,
    );

    expect(result.meta.total).toBe(20);
    expect(result.data).toHaveLength(20);
    const soldOut = SEED_PRODUCTS.filter((product) =>
      product.variants.every((variant) => variant.stock === 0),
    ).map((product) => product.slug);
    expect(soldOut.length).toBeGreaterThanOrEqual(1);
    for (const product of result.data) {
      expect(product.isPurchasable).toBe(!soldOut.includes(product.slug));
    }
  });

  it('returns destacados with 8 products in seed order', async () => {
    await runSeed();

    const result = await testApp.send<CollectionDetail>(CATALOG_PATTERNS.GET_COLLECTION, {
      slug: 'destacados',
    });

    expect(result.products).toHaveLength(8);
    expect(result.products.map((product) => product.slug)).toEqual(
      SEED_COLLECTIONS.find((collection) => collection.slug === 'destacados')?.productSlugs,
    );
  });
});

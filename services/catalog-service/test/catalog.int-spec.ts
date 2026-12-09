import { FrameMaterial, FrameShape, FrameSize } from '@visto/contracts';
import { createTestApp, type TestApp } from './support/test-app.js';

interface HealthBody {
  status: string;
  info?: Record<string, unknown>;
}

describe('catalog-service (integration)', () => {
  let testApp: TestApp;

  const createProduct = (slug: string) =>
    testApp.prisma.product.create({
      data: {
        slug,
        name: 'Aviator Classic',
        description: 'Lightweight aviator frame.',
        shape: FrameShape.AVIATOR,
        material: FrameMaterial.METAL,
        frameSize: FrameSize.M,
        lensWidth: 52,
        bridgeWidth: 18,
        templeLength: 140,
        frameWidth: 135,
        basePrice: 85000,
      },
    });

  const createVariant = (productId: string, sku: string, stock = 5) =>
    testApp.prisma.productVariant.create({
      data: { productId, sku, stock, colorName: 'Black', colorHex: '#000000' },
    });

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.resetData();
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('applies the migration and persists a product with its variant', async () => {
    const product = await createProduct('aviator-classic');
    const variant = await createVariant(product.id, 'AVI-BLK-M');

    const stored = await testApp.prisma.product.findUniqueOrThrow({
      where: { id: product.id },
      include: { variants: true },
    });

    expect(stored.isActive).toBe(true);
    expect(stored.variants).toHaveLength(1);
    expect(stored.variants[0]?.id).toBe(variant.id);
    expect(variant.isLowStockAlertSent).toBe(false);
  });

  it('rejects a negative stock update through the CHECK constraint', async () => {
    const product = await createProduct('negative-stock');
    const variant = await createVariant(product.id, 'NEG-STK-M', 2);

    await expect(
      testApp.prisma.productVariant.update({ where: { id: variant.id }, data: { stock: -1 } }),
    ).rejects.toThrow(/product_variants_stock_check/);
    await expect(
      testApp.prisma
        .$executeRaw`UPDATE product_variants SET stock = stock - 3 WHERE id = ${variant.id}::uuid`,
    ).rejects.toThrow(/product_variants_stock_check/);

    const stored = await testApp.prisma.productVariant.findUniqueOrThrow({
      where: { id: variant.id },
    });
    expect(stored.stock).toBe(2);
  });

  it('rejects a non positive base price', async () => {
    await createProduct('free-glasses');
    await expect(
      testApp.prisma.product.update({
        where: { slug: 'free-glasses' },
        data: { basePrice: 0 },
      }),
    ).rejects.toThrow(/products_base_price_check/);
  });

  it('rejects a duplicated sku', async () => {
    const product = await createProduct('duplicated-sku');
    await createVariant(product.id, 'DUP-SKU-M');

    await expect(createVariant(product.id, 'DUP-SKU-M')).rejects.toThrow(/Unique constraint/);
  });

  it('boots the app and answers GET /health', async () => {
    const response = await fetch(`${testApp.baseUrl}/health`);
    const body = (await response.json()) as HealthBody;

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.info).toHaveProperty('database');
    expect(body.info).toHaveProperty('rabbitmq');
  });
});

import { jest } from '@jest/globals';
import {
  type AdminProduct,
  type AdminVariant,
  CATALOG_PATTERNS,
  CATALOG_RULES,
  type CreateProductPayload,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type ListProductsPayload,
  type Paginated,
  type ProductDetail,
  type ProductSummary,
  ProductSort,
  Role,
  StockStatus,
  type VariantInput,
} from '@visto/contracts';
import { FORBIDDEN_MESSAGE } from '@visto/nest-common';
import {
  MAX_VARIANTS_MESSAGE,
  PRODUCT_SLUG_TAKEN_MESSAGE,
  SKU_TAKEN_MESSAGE,
  VARIANT_NOT_FOUND_MESSAGE,
} from '../src/admin-products/admin-products.constants.js';
import { StockEventsPublisher } from '../src/stock/stock-events.publisher.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../src/products/products.service.js';
import { createTestApp, type TestApp } from './support/test-app.js';

const ADMIN = { role: Role.ADMIN, userId: 'admin-1' };
const CUSTOMER = { role: Role.CUSTOMER, userId: 'customer-1' };
const THRESHOLD = 10;
const LIST_QUERY = { page: 1, pageSize: 20, sort: ProductSort.NAME_ASC };

describe('catalog-service admin handlers (integration)', () => {
  let testApp: TestApp;
  let skuCounter = 0;

  const buildVariant = (overrides: Partial<VariantInput> = {}): VariantInput => ({
    colorName: 'Black',
    colorHex: '#000000',
    sku: `SKU-${(skuCounter += 1)}`,
    stock: 50,
    images: [],
    ...overrides,
  });

  const buildProduct = (overrides: Partial<CreateProductPayload> = {}): CreateProductPayload => ({
    name: 'Aviator Classic',
    description: 'Lightweight frame',
    shape: FrameShape.AVIATOR,
    material: FrameMaterial.METAL,
    frameSize: FrameSize.M,
    lensWidth: 52,
    bridgeWidth: 18,
    templeLength: 140,
    frameWidth: 135,
    basePrice: 85000,
    variants: [buildVariant()],
    ...overrides,
  });

  const createProduct = (overrides: Partial<CreateProductPayload> = {}) =>
    testApp.send<AdminProduct>(CATALOG_PATTERNS.CREATE_PRODUCT, buildProduct(overrides), ADMIN);

  const getAdmin = (id: string) =>
    testApp.send<AdminProduct>(CATALOG_PATTERNS.ADMIN_GET_PRODUCT, { id }, ADMIN);

  const adminList = (overrides: Record<string, unknown> = {}) =>
    testApp.send<Paginated<AdminProduct>>(
      CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS,
      { ...LIST_QUERY, ...overrides },
      ADMIN,
    );

  const publicSlugs = async (): Promise<string[]> => {
    const query: ListProductsPayload = { ...LIST_QUERY };
    const result = await testApp.send<Paginated<ProductSummary>>(
      CATALOG_PATTERNS.LIST_PRODUCTS,
      query,
    );
    return result.data.map((product) => product.slug);
  };

  const getFlag = async (variantId: string): Promise<boolean> => {
    const row = await testApp.prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { isLowStockAlertSent: true },
    });
    return row.isLowStockAlertSent;
  };

  const updateVariant = (productId: string, variantId: string, data: Record<string, unknown>) =>
    testApp.send<AdminVariant>(
      CATALOG_PATTERNS.UPDATE_VARIANT,
      { productId, variantId, data },
      ADMIN,
    );

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.resetData();
  });

  afterAll(async () => {
    await testApp.close();
  });

  describe('authorization', () => {
    it.each([
      [CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS, LIST_QUERY],
      [CATALOG_PATTERNS.ADMIN_GET_PRODUCT, { id: '00000000-0000-4000-8000-000000000000' }],
      [CATALOG_PATTERNS.CREATE_PRODUCT, buildProduct()],
      [CATALOG_PATTERNS.UPDATE_PRODUCT, { id: '00000000-0000-4000-8000-000000000000', data: {} }],
      [CATALOG_PATTERNS.DELETE_PRODUCT, { id: '00000000-0000-4000-8000-000000000000' }],
      [
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: '00000000-0000-4000-8000-000000000000', data: buildVariant() },
      ],
    ])('answers 403 to a customer on %s', async (pattern, data) => {
      const error = await testApp.sendExpectingError(pattern, data, CUSTOMER);
      expect(error).toMatchObject({ statusCode: 403, message: FORBIDDEN_MESSAGE });
    });

    it('answers 403 when the role is missing', async () => {
      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS,
        LIST_QUERY,
      );
      expect(error.statusCode).toBe(403);
    });
  });

  describe('create product', () => {
    it('creates with a generated slug and a collision suffix', async () => {
      const first = await createProduct({ name: 'Armazón Clásico' });
      const second = await createProduct({ name: 'Armazón Clásico' });
      const third = await createProduct({ name: 'Armazón Clásico' });

      expect(first.slug).toBe('armazon-clasico');
      expect(second.slug).toBe('armazon-clasico-2');
      expect(third.slug).toBe('armazon-clasico-3');
      expect(first).toMatchObject({
        isActive: true,
        model3dUrl: null,
        isPurchasable: true,
        stockStatus: StockStatus.IN_STOCK,
        totalStock: 50,
      });
      expect(first.variants).toHaveLength(1);
    });

    it('answers 409 for an explicit duplicate slug', async () => {
      await createProduct({ slug: 'my-slug' });

      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.CREATE_PRODUCT,
        buildProduct({ slug: 'my-slug' }),
        ADMIN,
      );

      expect(error).toMatchObject({ statusCode: 409, message: PRODUCT_SLUG_TAKEN_MESSAGE });
    });

    it('answers 409 for a duplicate sku and creates nothing', async () => {
      await createProduct({ variants: [buildVariant({ sku: 'DUP-1' })] });

      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.CREATE_PRODUCT,
        buildProduct({ name: 'Other', variants: [buildVariant({ sku: 'DUP-1' })] }),
        ADMIN,
      );

      expect(error).toMatchObject({ statusCode: 409, message: SKU_TAKEN_MESSAGE });
      expect(await testApp.prisma.product.count()).toBe(1);
    });

    it('initializes the alert flag from the stock and orders variants by creation', async () => {
      const product = await createProduct({
        variants: [
          buildVariant({ stock: 3, colorName: 'Low' }),
          buildVariant({ stock: 80, colorName: 'High' }),
        ],
      });

      const flags = await Promise.all(product.variants.map((variant) => getFlag(variant.id)));
      expect(flags).toEqual([true, false]);
      expect(product.stockStatus).toBe(StockStatus.LOW);
    });
  });

  describe('update product', () => {
    it('applies a partial update', async () => {
      const product = await createProduct();

      const updated = await testApp.send<AdminProduct>(
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: product.id, data: { name: 'Renamed', basePrice: 99000, model3dUrl: null } },
        ADMIN,
      );

      expect(updated).toMatchObject({ name: 'Renamed', basePrice: 99000, slug: product.slug });
    });

    it('answers 409 on a slug conflict and accepts a free slug', async () => {
      const first = await createProduct({ slug: 'first' });
      const second = await createProduct({ slug: 'second' });

      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: second.id, data: { slug: first.slug } },
        ADMIN,
      );
      expect(error).toMatchObject({ statusCode: 409, message: PRODUCT_SLUG_TAKEN_MESSAGE });

      const updated = await testApp.send<AdminProduct>(
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: second.id, data: { slug: 'second-renamed' } },
        ADMIN,
      );
      expect(updated.slug).toBe('second-renamed');
    });

    it('answers 404 for a missing product', async () => {
      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: '00000000-0000-4000-8000-000000000000', data: { name: 'X' } },
        ADMIN,
      );
      expect(error).toMatchObject({ statusCode: 404, message: PRODUCT_NOT_FOUND_MESSAGE });
    });
  });

  describe('soft delete and reactivation', () => {
    it('hides the product from the public handlers and shows it again when reactivated', async () => {
      const product = await createProduct({ slug: 'visible' });
      expect(await publicSlugs()).toEqual(['visible']);

      const deleted = await testApp.send<AdminProduct>(
        CATALOG_PATTERNS.DELETE_PRODUCT,
        { id: product.id },
        ADMIN,
      );
      const deletedAgain = await testApp.send<AdminProduct>(
        CATALOG_PATTERNS.DELETE_PRODUCT,
        { id: product.id },
        ADMIN,
      );
      expect(deleted).toMatchObject({ isActive: false, isPurchasable: false });
      expect(deletedAgain.isActive).toBe(false);
      expect(await publicSlugs()).toEqual([]);
      const publicError = await testApp.sendExpectingError(CATALOG_PATTERNS.GET_PRODUCT, {
        slug: 'visible',
      });
      expect(publicError.statusCode).toBe(404);
      expect((await getAdmin(product.id)).isActive).toBe(false);

      await testApp.send<AdminProduct>(
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: product.id, data: { isActive: true } },
        ADMIN,
      );
      expect(await publicSlugs()).toEqual(['visible']);
      const detail = await testApp.send<ProductDetail>(CATALOG_PATTERNS.GET_PRODUCT, {
        slug: 'visible',
      });
      expect(detail.slug).toBe('visible');
    });

    it('answers 404 when deleting a missing product', async () => {
      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.DELETE_PRODUCT,
        { id: '00000000-0000-4000-8000-000000000000' },
        ADMIN,
      );
      expect(error.statusCode).toBe(404);
    });
  });

  describe('variants', () => {
    it('creates a variant and rejects a duplicate sku', async () => {
      const product = await createProduct();

      const variant = await testApp.send<AdminVariant>(
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: product.id, data: buildVariant({ sku: 'NEW-1', stock: 4 }) },
        ADMIN,
      );
      expect(variant).toMatchObject({
        sku: 'NEW-1',
        stockStatus: StockStatus.LOW,
        isPurchasable: true,
      });
      expect(await getFlag(variant.id)).toBe(true);

      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: product.id, data: buildVariant({ sku: 'NEW-1' }) },
        ADMIN,
      );
      expect(error).toMatchObject({ statusCode: 409, message: SKU_TAKEN_MESSAGE });
    });

    it('answers 404 when creating a variant for a missing product', async () => {
      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: '00000000-0000-4000-8000-000000000000', data: buildVariant() },
        ADMIN,
      );
      expect(error).toMatchObject({ statusCode: 404, message: PRODUCT_NOT_FOUND_MESSAGE });
    });

    it('enforces the maximum of active variants and frees a slot when one is deleted', async () => {
      const product = await createProduct({
        variants: Array.from({ length: CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT }, () =>
          buildVariant(),
        ),
      });

      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: product.id, data: buildVariant() },
        ADMIN,
      );
      expect(error).toMatchObject({ statusCode: 409, message: MAX_VARIANTS_MESSAGE });

      const [first] = product.variants;
      await testApp.send<AdminVariant>(
        CATALOG_PATTERNS.DELETE_VARIANT,
        { productId: product.id, variantId: first?.id },
        ADMIN,
      );
      const created = await testApp.send<AdminVariant>(
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: product.id, data: buildVariant() },
        ADMIN,
      );
      expect(created.isActive).toBe(true);
    });

    it('answers 404 when the variant belongs to another product', async () => {
      const first = await createProduct();
      const second = await createProduct();
      const foreignVariantId = second.variants[0]?.id;

      const updateError = await testApp.sendExpectingError(
        CATALOG_PATTERNS.UPDATE_VARIANT,
        { productId: first.id, variantId: foreignVariantId, data: { stock: 1 } },
        ADMIN,
      );
      const deleteError = await testApp.sendExpectingError(
        CATALOG_PATTERNS.DELETE_VARIANT,
        { productId: first.id, variantId: foreignVariantId },
        ADMIN,
      );

      expect(updateError).toMatchObject({ statusCode: 404, message: VARIANT_NOT_FOUND_MESSAGE });
      expect(deleteError).toMatchObject({ statusCode: 404, message: VARIANT_NOT_FOUND_MESSAGE });
      expect((await getAdmin(second.id)).variants[0]?.stock).toBe(50);
    });

    it('updates a variant, answers 409 on a duplicate sku and keeps inactive variants in admin reads', async () => {
      const product = await createProduct({
        variants: [buildVariant({ sku: 'A-1' }), buildVariant({ sku: 'B-1' })],
      });
      const [a, b] = product.variants;

      const error = await testApp.sendExpectingError(
        CATALOG_PATTERNS.UPDATE_VARIANT,
        { productId: product.id, variantId: b?.id, data: { sku: 'A-1' } },
        ADMIN,
      );
      expect(error).toMatchObject({ statusCode: 409, message: SKU_TAKEN_MESSAGE });

      const deleted = await testApp.send<AdminVariant>(
        CATALOG_PATTERNS.DELETE_VARIANT,
        { productId: product.id, variantId: a?.id },
        ADMIN,
      );
      const deletedAgain = await testApp.send<AdminVariant>(
        CATALOG_PATTERNS.DELETE_VARIANT,
        { productId: product.id, variantId: a?.id },
        ADMIN,
      );
      expect(deleted).toMatchObject({ isActive: false, isPurchasable: false });
      expect(deletedAgain.isActive).toBe(false);

      const reloaded = await getAdmin(product.id);
      expect(reloaded.variants.map((variant) => variant.id)).toEqual([a?.id, b?.id]);
      expect(reloaded.totalStock).toBe(50);

      const reactivated = await updateVariant(product.id, a?.id ?? '', {
        isActive: true,
        colorName: 'Renamed',
      });
      expect(reactivated).toMatchObject({ isActive: true, colorName: 'Renamed' });
      expect((await getAdmin(product.id)).totalStock).toBe(100);
    });
  });

  describe('admin list', () => {
    const seedStockMatrix = async () => {
      await createProduct({ name: 'A In Stock', variants: [buildVariant({ stock: 50 })] });
      await createProduct({
        name: 'B Low',
        variants: [buildVariant({ stock: 50 }), buildVariant({ stock: THRESHOLD })],
      });
      await createProduct({ name: 'C Out', variants: [buildVariant({ stock: 0 })] });
      const inactiveVariantsOnly = await createProduct({
        name: 'D Only Inactive Variant',
        variants: [buildVariant({ stock: 50 })],
      });
      await updateVariant(inactiveVariantsOnly.id, inactiveVariantsOnly.variants[0]?.id ?? '', {
        isActive: false,
      });
      const inactive = await createProduct({
        name: 'E Inactive Product',
        variants: [buildVariant({ stock: 50 })],
      });
      await testApp.send(CATALOG_PATTERNS.DELETE_PRODUCT, { id: inactive.id }, ADMIN);
      await createProduct({ name: 'F No Variants', variants: [] });
    };

    const names = (result: Paginated<AdminProduct>) => result.data.map((product) => product.name);

    it('lists every product, including hidden ones', async () => {
      await seedStockMatrix();

      const result = await adminList();

      expect(result.meta.total).toBe(6);
      expect(names(result)).toEqual([
        'A In Stock',
        'B Low',
        'C Out',
        'D Only Inactive Variant',
        'E Inactive Product',
        'F No Variants',
      ]);
      expect(await publicSlugs()).toEqual(['a-in-stock', 'b-low', 'c-out']);
    });

    it('filters by isActive with a correct total', async () => {
      await seedStockMatrix();

      const inactive = await adminList({ isActive: false });
      const active = await adminList({ isActive: true, pageSize: 2 });

      expect(names(inactive)).toEqual(['E Inactive Product']);
      expect(inactive.meta.total).toBe(1);
      expect(active.meta).toEqual({ page: 1, pageSize: 2, total: 5 });
      expect(active.data).toHaveLength(2);
    });

    it('filters by stock status with a correct total', async () => {
      await seedStockMatrix();

      const out = await adminList({ stockStatus: StockStatus.OUT });
      const low = await adminList({ stockStatus: StockStatus.LOW });
      const inStock = await adminList({ stockStatus: StockStatus.IN_STOCK });

      expect(names(out)).toEqual(['C Out', 'D Only Inactive Variant', 'F No Variants']);
      expect(out.meta.total).toBe(3);
      expect(names(low)).toEqual(['B Low']);
      expect(low.meta.total).toBe(1);
      expect(names(inStock)).toEqual(['A In Stock', 'E Inactive Product']);
      expect(inStock.meta.total).toBe(2);
    });

    it('combines stock status with the shared filters and pagination', async () => {
      await seedStockMatrix();

      const result = await adminList({
        stockStatus: StockStatus.OUT,
        search: 'inactive',
        pageSize: 1,
      });

      expect(result.meta.total).toBe(1);
      expect(names(result)).toEqual(['D Only Inactive Variant']);
    });
  });

  describe('stock alerts', () => {
    it('raises one alert while low, none while it stays low, re-arms after a restock', async () => {
      const publisher = testApp.app.get(StockEventsPublisher);
      const lowSpy = jest.spyOn(publisher, 'publishLowStockReached');
      const product = await createProduct({ variants: [buildVariant({ stock: 50 })] });
      const variantId = product.variants[0]?.id ?? '';
      expect(await getFlag(variantId)).toBe(false);

      const low = await updateVariant(product.id, variantId, { stock: THRESHOLD });
      expect(low.stockStatus).toBe(StockStatus.LOW);
      expect(await getFlag(variantId)).toBe(true);
      expect(lowSpy).toHaveBeenCalledTimes(1);

      await updateVariant(product.id, variantId, { stock: 3 });
      expect(await getFlag(variantId)).toBe(true);
      expect(lowSpy).toHaveBeenCalledTimes(1);

      const restocked = await updateVariant(product.id, variantId, { stock: THRESHOLD + 1 });
      expect(restocked.stockStatus).toBe(StockStatus.IN_STOCK);
      expect(await getFlag(variantId)).toBe(false);
      expect(lowSpy).toHaveBeenCalledTimes(1);

      await updateVariant(product.id, variantId, { stock: 2 });
      expect(await getFlag(variantId)).toBe(true);
      expect(lowSpy).toHaveBeenCalledTimes(2);
      lowSpy.mockRestore();
    });

    it('raises only the depleted alert and keeps the flag set when stock reaches zero', async () => {
      const publisher = testApp.app.get(StockEventsPublisher);
      const lowSpy = jest.spyOn(publisher, 'publishLowStockReached');
      const depletedSpy = jest.spyOn(publisher, 'publishDepleted');
      const product = await createProduct({ variants: [buildVariant({ stock: 50 })] });
      const variantId = product.variants[0]?.id ?? '';

      const depleted = await updateVariant(product.id, variantId, { stock: 0 });

      expect(depleted.stockStatus).toBe(StockStatus.OUT);
      expect(depleted.isPurchasable).toBe(false);
      expect(await getFlag(variantId)).toBe(true);
      expect(lowSpy).not.toHaveBeenCalled();
      expect(depletedSpy).toHaveBeenCalledTimes(1);
      lowSpy.mockRestore();
      depletedSpy.mockRestore();
    });
  });
});

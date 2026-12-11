import { jest } from '@jest/globals';
import {
  CATALOG_PATTERNS,
  FrameMaterial,
  FrameShape,
  FrameSize,
  ReservationStatus,
  type StockReservationResult,
  type ProductSummary,
  type VariantAvailability,
} from '@visto/contracts';
import { randomUUID } from 'node:crypto';
import { VARIANT_NOT_FOUND_MESSAGE } from '../src/admin-products/admin-products.constants.js';
import { StockEventsPublisher } from '../src/stock/stock-events.publisher.js';
import {
  RESERVATION_ALREADY_CONFIRMED_MESSAGE,
  RESERVATION_ALREADY_RELEASED_MESSAGE,
  RESERVATION_NOT_FOUND_MESSAGE,
  STOCK_UNAVAILABLE_MESSAGE,
  TOO_MANY_ITEMS_MESSAGE,
} from '../src/stock/stock.constants.js';
import { createTestApp, type TestApp } from './support/test-app.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('catalog-service stock handlers (integration)', () => {
  let testApp: TestApp;
  let skuCounter = 0;

  const createVariant = async (
    stock: number,
    isActive = true,
    images: string[] = [],
  ): Promise<string> => {
    const product = await testApp.prisma.product.create({
      data: {
        slug: `p-${randomUUID()}`,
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
        isActive,
      },
    });
    const productId = product.id;
    skuCounter += 1;
    const variant = await testApp.prisma.productVariant.create({
      data: {
        productId,
        colorName: 'Black',
        colorHex: '#000000',
        sku: `STK-${skuCounter}`,
        stock,
        images,
        isLowStockAlertSent: stock <= 10,
      },
    });
    return variant.id;
  };

  const reserve = (orderId: string, items: { variantId: string; quantity: number }[]) =>
    testApp.send<StockReservationResult>(CATALOG_PATTERNS.RESERVE_STOCK, { orderId, items });

  const reserveError = (orderId: string, items: { variantId: string; quantity: number }[]) =>
    testApp.sendExpectingError(CATALOG_PATTERNS.RESERVE_STOCK, { orderId, items });

  const release = (orderId: string) =>
    testApp.send<StockReservationResult>(CATALOG_PATTERNS.RELEASE_STOCK, { orderId });

  const confirm = (orderId: string) =>
    testApp.send<StockReservationResult>(CATALOG_PATTERNS.CONFIRM_STOCK, { orderId });

  const getStock = async (variantId: string): Promise<number> => {
    const row = await testApp.prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { stock: true },
    });
    return row.stock;
  };

  const getFlag = async (variantId: string): Promise<boolean> => {
    const row = await testApp.prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { isLowStockAlertSent: true },
    });
    return row.isLowStockAlertSent;
  };

  const countReservations = (): Promise<number> => testApp.prisma.stockReservation.count();

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.resetData();
  });

  afterAll(async () => {
    await testApp.close();
  });

  describe('GET_VARIANTS', () => {
    it('keeps the requested order, omits missing ids and computes isPurchasable', async () => {
      const active = await createVariant(5);
      const empty = await createVariant(0);
      const productOff = await createVariant(5, false);
      const variantOff = await createVariant(5);
      await testApp.prisma.productVariant.update({
        where: { id: variantOff },
        data: { isActive: false },
      });

      const result = await testApp.send<VariantAvailability[]>(CATALOG_PATTERNS.GET_VARIANTS, {
        variantIds: [variantOff, MISSING_ID, active, productOff, empty, active],
      });

      expect(result.map((item) => item.variantId)).toEqual([variantOff, active, productOff, empty]);
      expect(result.map((item) => item.isPurchasable)).toEqual([false, true, false, false]);
      expect(result[1]).toMatchObject({
        unitPrice: 85000,
        stock: 5,
        productName: 'Aviator Classic',
      });
    });

    it('exposes the first image as imageUrl or null', async () => {
      const withImages = await createVariant(5, true, [
        'https://cdn.visto.test/1.jpg',
        'https://cdn.visto.test/2.jpg',
      ]);
      const withoutImages = await createVariant(5);

      const result = await testApp.send<VariantAvailability[]>(CATALOG_PATTERNS.GET_VARIANTS, {
        variantIds: [withImages, withoutImages],
      });

      expect(result.map((item) => item.imageUrl)).toEqual(['https://cdn.visto.test/1.jpg', null]);
    });

    it('answers an empty list and rejects too many ids', async () => {
      expect(
        await testApp.send<VariantAvailability[]>(CATALOG_PATTERNS.GET_VARIANTS, {
          variantIds: [],
        }),
      ).toEqual([]);

      const error = await testApp.sendExpectingError(CATALOG_PATTERNS.GET_VARIANTS, {
        variantIds: Array.from({ length: 51 }, () => randomUUID()),
      });
      expect(error).toMatchObject({ statusCode: 400, message: TOO_MANY_ITEMS_MESSAGE });
    });
  });

  describe('GET_PRODUCT_SUMMARIES', () => {
    const getProductId = async (variantId: string): Promise<string> => {
      const row = await testApp.prisma.productVariant.findUniqueOrThrow({
        where: { id: variantId },
        select: { productId: true },
      });
      return row.productId;
    };

    it('includes inactive products, keeps the order and computes isPurchasable', async () => {
      const inStock = await getProductId(await createVariant(5));
      const noStock = await getProductId(await createVariant(0));
      const inactive = await getProductId(await createVariant(5, false));

      const result = await testApp.send<ProductSummary[]>(CATALOG_PATTERNS.GET_PRODUCT_SUMMARIES, {
        productIds: [inactive, MISSING_ID, inStock, noStock, inStock],
      });

      expect(result.map((item) => item.id)).toEqual([inactive, inStock, noStock]);
      expect(result.map((item) => item.isPurchasable)).toEqual([false, true, false]);
    });

    it('answers an empty list and rejects too many ids', async () => {
      expect(
        await testApp.send<ProductSummary[]>(CATALOG_PATTERNS.GET_PRODUCT_SUMMARIES, {
          productIds: [],
        }),
      ).toEqual([]);

      const error = await testApp.sendExpectingError(CATALOG_PATTERNS.GET_PRODUCT_SUMMARIES, {
        productIds: Array.from({ length: 101 }, () => randomUUID()),
      });
      expect(error).toMatchObject({ statusCode: 400, message: TOO_MANY_ITEMS_MESSAGE });
    });
  });

  describe('RESERVE_STOCK', () => {
    it('decrements the stock once and is idempotent per order', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();

      const first = await reserve(orderId, [{ variantId, quantity: 4 }]);
      const second = await reserve(orderId, [{ variantId, quantity: 4 }]);

      expect(first).toEqual({ orderId, status: ReservationStatus.RESERVED });
      expect(second).toEqual(first);
      expect(await getStock(variantId)).toBe(16);
      expect(await countReservations()).toBe(1);
    });

    it('merges duplicated variants', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();

      await reserve(orderId, [
        { variantId, quantity: 2 },
        { variantId, quantity: 3 },
      ]);

      expect(await getStock(variantId)).toBe(15);
      const items = await testApp.prisma.stockReservationItem.findMany();
      expect(items).toHaveLength(1);
      expect(items[0]?.quantity).toBe(5);
    });

    it('is all or nothing when one item is short', async () => {
      const enough = await createVariant(10);
      const short = await createVariant(1);
      const orderId = randomUUID();

      const error = await reserveError(orderId, [
        { variantId: enough, quantity: 2 },
        { variantId: short, quantity: 2 },
      ]);

      expect(error).toMatchObject({ statusCode: 409, message: STOCK_UNAVAILABLE_MESSAGE });
      expect(await getStock(enough)).toBe(10);
      expect(await getStock(short)).toBe(1);
      expect(await countReservations()).toBe(0);
    });

    it('answers 404 for an unknown variant', async () => {
      const variantId = await createVariant(10);

      const error = await reserveError(randomUUID(), [
        { variantId, quantity: 1 },
        { variantId: MISSING_ID, quantity: 1 },
      ]);

      expect(error).toMatchObject({ statusCode: 404, message: VARIANT_NOT_FOUND_MESSAGE });
      expect(await getStock(variantId)).toBe(10);
    });

    it('answers 409 for an inactive variant and for an inactive product', async () => {
      const variantOff = await createVariant(10);
      await testApp.prisma.productVariant.update({
        where: { id: variantOff },
        data: { isActive: false },
      });
      const productOff = await createVariant(10, false);

      const variantError = await reserveError(randomUUID(), [
        { variantId: variantOff, quantity: 1 },
      ]);
      const productError = await reserveError(randomUUID(), [
        { variantId: productOff, quantity: 1 },
      ]);

      expect(variantError).toMatchObject({ statusCode: 409, message: STOCK_UNAVAILABLE_MESSAGE });
      expect(productError).toMatchObject({ statusCode: 409, message: STOCK_UNAVAILABLE_MESSAGE });
      expect(await getStock(variantOff)).toBe(10);
      expect(await getStock(productOff)).toBe(10);
    });

    it('answers 400 for an invalid quantity', async () => {
      const variantId = await createVariant(10);

      const error = await reserveError(randomUUID(), [{ variantId, quantity: 0 }]);

      expect(error.statusCode).toBe(400);
    });

    it('never oversells with 10 parallel reserves on a stock of 3', async () => {
      const variantId = await createVariant(3);

      const outcomes = await Promise.allSettled(
        Array.from({ length: 10 }, () => reserve(randomUUID(), [{ variantId, quantity: 1 }])),
      );

      const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      const rejected = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
      );
      expect(fulfilled).toHaveLength(3);
      expect(rejected).toHaveLength(7);
      expect(
        rejected.every((outcome) => (outcome.reason as { statusCode: number }).statusCode === 409),
      ).toBe(true);
      expect(await getStock(variantId)).toBe(0);
      expect(await countReservations()).toBe(3);
    });

    it('decrements once with 5 parallel reserves of the same order', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();

      const results = await Promise.all(
        Array.from({ length: 5 }, () => reserve(orderId, [{ variantId, quantity: 2 }])),
      );

      expect(results.every((result) => result.status === ReservationStatus.RESERVED)).toBe(true);
      expect(await countReservations()).toBe(1);
      expect(await getStock(variantId)).toBe(18);
    });
  });

  describe('RELEASE_STOCK and CONFIRM_STOCK', () => {
    it('release restores the stock and is idempotent', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);

      const first = await release(orderId);
      const second = await release(orderId);

      expect(first).toEqual({ orderId, status: ReservationStatus.RELEASED });
      expect(second).toEqual(first);
      expect(await getStock(variantId)).toBe(20);
    });

    it('release restores the stock of a variant that became inactive', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);
      await testApp.prisma.productVariant.update({
        where: { id: variantId },
        data: { isActive: false },
      });

      await release(orderId);

      expect(await getStock(variantId)).toBe(20);
    });

    it('answers 404 for an unknown reservation', async () => {
      const releaseError = await testApp.sendExpectingError(CATALOG_PATTERNS.RELEASE_STOCK, {
        orderId: randomUUID(),
      });
      const confirmError = await testApp.sendExpectingError(CATALOG_PATTERNS.CONFIRM_STOCK, {
        orderId: randomUUID(),
      });

      expect(releaseError).toMatchObject({
        statusCode: 404,
        message: RESERVATION_NOT_FOUND_MESSAGE,
      });
      expect(confirmError).toMatchObject({
        statusCode: 404,
        message: RESERVATION_NOT_FOUND_MESSAGE,
      });
    });

    it('answers 409 when releasing a confirmed reservation', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);
      await confirm(orderId);

      const error = await testApp.sendExpectingError(CATALOG_PATTERNS.RELEASE_STOCK, { orderId });

      expect(error).toMatchObject({
        statusCode: 409,
        message: RESERVATION_ALREADY_CONFIRMED_MESSAGE,
      });
      expect(await getStock(variantId)).toBe(15);
    });

    it('answers 409 when confirming a released reservation', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);
      await release(orderId);

      const error = await testApp.sendExpectingError(CATALOG_PATTERNS.CONFIRM_STOCK, { orderId });

      expect(error).toMatchObject({
        statusCode: 409,
        message: RESERVATION_ALREADY_RELEASED_MESSAGE,
      });
      expect(await getStock(variantId)).toBe(20);
    });

    it('confirm is idempotent and does not change the stock', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);

      const first = await confirm(orderId);
      const second = await confirm(orderId);

      expect(first).toEqual({ orderId, status: ReservationStatus.CONFIRMED });
      expect(second).toEqual(first);
      expect(await getStock(variantId)).toBe(15);
    });

    it('lets exactly one of a parallel release and confirm win', async () => {
      const variantId = await createVariant(20);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);

      const [releaseOutcome, confirmOutcome] = await Promise.allSettled([
        release(orderId),
        confirm(orderId),
      ]);

      const isReleaseWinner = releaseOutcome.status === 'fulfilled';
      expect([releaseOutcome.status, confirmOutcome.status].sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      const stored = await testApp.prisma.stockReservation.findUniqueOrThrow({
        where: { orderId },
      });
      expect(stored.status).toBe(isReleaseWinner ? 'RELEASED' : 'CONFIRMED');
      expect(await getStock(variantId)).toBe(isReleaseWinner ? 20 : 15);
    });
  });

  describe('stock alerts', () => {
    it('publishes the low alert once when a reserve crosses the threshold', async () => {
      const publisher = testApp.app.get(StockEventsPublisher);
      const lowSpy = jest.spyOn(publisher, 'publishLowStockReached');
      const depletedSpy = jest.spyOn(publisher, 'publishDepleted');
      const variantId = await createVariant(12);

      await reserve(randomUUID(), [{ variantId, quantity: 3 }]);
      await reserve(randomUUID(), [{ variantId, quantity: 1 }]);

      expect(lowSpy).toHaveBeenCalledTimes(1);
      expect(lowSpy.mock.calls[0]?.[0]).toMatchObject({ variantId, stock: 9, threshold: 10 });
      expect(depletedSpy).not.toHaveBeenCalled();
      expect(await getFlag(variantId)).toBe(true);
      lowSpy.mockRestore();
      depletedSpy.mockRestore();
    });

    it('publishes the depleted alert when a reserve reaches zero', async () => {
      const publisher = testApp.app.get(StockEventsPublisher);
      const lowSpy = jest.spyOn(publisher, 'publishLowStockReached');
      const depletedSpy = jest.spyOn(publisher, 'publishDepleted');
      const variantId = await createVariant(20);

      await reserve(randomUUID(), [{ variantId, quantity: 20 }]);

      expect(depletedSpy).toHaveBeenCalledTimes(1);
      expect(depletedSpy.mock.calls[0]?.[0]).toMatchObject({ variantId });
      expect(lowSpy).not.toHaveBeenCalled();
      lowSpy.mockRestore();
      depletedSpy.mockRestore();
    });

    it('re-arms the flag when a release goes back above the threshold', async () => {
      const variantId = await createVariant(12);
      const orderId = randomUUID();
      await reserve(orderId, [{ variantId, quantity: 5 }]);
      expect(await getFlag(variantId)).toBe(true);

      await release(orderId);

      expect(await getStock(variantId)).toBe(12);
      expect(await getFlag(variantId)).toBe(false);
    });
  });
});

import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { RpcException } from '@nestjs/microservices';
import { CATALOG_RULES, Role, StockStatus, type VariantInput } from '@visto/contracts';
import { FORBIDDEN_MESSAGE } from '@visto/nest-common';
import { buildVariantRow } from '../../test/support/admin-rows.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../products/products.service.js';
import type { StockAlertService } from '../stock/stock-alert.service.js';
import {
  MAX_VARIANTS_MESSAGE,
  SKU_TAKEN_MESSAGE,
  VARIANT_NOT_FOUND_MESSAGE,
} from './admin-products.constants.js';
import type { AdminVariantRow } from './admin-product.mapper.js';
import { AdminVariantsService } from './admin-variants.service.js';

const THRESHOLD = 10;
const ADMIN = { correlationId: 'corr-1', userId: 'u-1', role: Role.ADMIN };
const CUSTOMER = { correlationId: 'corr-1', userId: 'u-2', role: Role.CUSTOMER };
const INPUT: VariantInput = {
  colorName: 'Blue',
  colorHex: '#0000FF',
  sku: 'AV-9',
  stock: 4,
  images: [],
};

function uniqueError(): Error {
  return Object.assign(new Error('unique'), { code: 'P2002' });
}

function buildService() {
  const product = { findUnique: jest.fn<(args: unknown) => Promise<unknown>>() };
  const productVariant = {
    count: jest.fn<(args: unknown) => Promise<number>>(),
    create: jest.fn<(args: unknown) => Promise<AdminVariantRow>>(),
    update: jest.fn<(args: unknown) => Promise<AdminVariantRow>>(),
    findFirst: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  product.findUnique.mockResolvedValue({ isActive: true });
  productVariant.count.mockResolvedValue(1);
  productVariant.create.mockResolvedValue(buildVariantRow());
  productVariant.update.mockResolvedValue(buildVariantRow());
  productVariant.findFirst.mockResolvedValue({
    ...buildVariantRow({ stock: 20 }),
    product: { isActive: true },
  });
  const syncAlerts = jest.fn<StockAlertService['syncAlerts']>().mockResolvedValue([]);
  const config = { get: jest.fn(() => THRESHOLD) };
  const service = new AdminVariantsService(
    { product, productVariant } as unknown as PrismaService,
    config as unknown as ConfigService<never, true>,
    { syncAlerts } as unknown as StockAlertService,
  );
  return { service, product, productVariant, syncAlerts };
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject');
}

function expectRpcError(error: unknown, statusCode: number, message: string): void {
  expect(error).toBeInstanceOf(RpcException);
  expect((error as RpcException).getError()).toMatchObject({ statusCode, message });
}

describe('AdminVariantsService authorization', () => {
  it.each([
    ['create', (s: AdminVariantsService) => s.create(CUSTOMER, { productId: 'p1', data: INPUT })],
    [
      'update',
      (s: AdminVariantsService) =>
        s.update(CUSTOMER, { productId: 'p1', variantId: 'v1', data: {} }),
    ],
    [
      'remove',
      (s: AdminVariantsService) => s.remove(CUSTOMER, { productId: 'p1', variantId: 'v1' }),
    ],
  ])('rejects %s with 403 before touching the database', async (_name, call) => {
    const { service, product, productVariant } = buildService();

    expectRpcError(await captureError(call(service)), HttpStatus.FORBIDDEN, FORBIDDEN_MESSAGE);
    expect(product.findUnique).not.toHaveBeenCalled();
    expect(productVariant.findFirst).not.toHaveBeenCalled();
    expect(productVariant.create).not.toHaveBeenCalled();
    expect(productVariant.update).not.toHaveBeenCalled();
  });
});

describe('AdminVariantsService.create', () => {
  it('throws 404 when the product is missing', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue(null);

    expectRpcError(
      await captureError(service.create(ADMIN, { productId: 'x', data: INPUT })),
      HttpStatus.NOT_FOUND,
      PRODUCT_NOT_FOUND_MESSAGE,
    );
  });

  it('throws 409 when the product already has the maximum of active variants', async () => {
    const { service, productVariant } = buildService();
    productVariant.count.mockResolvedValue(CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT);

    expectRpcError(
      await captureError(service.create(ADMIN, { productId: 'p1', data: INPUT })),
      HttpStatus.CONFLICT,
      MAX_VARIANTS_MESSAGE,
    );
    expect(productVariant.create).not.toHaveBeenCalled();
    expect(productVariant.count).toHaveBeenCalledWith({
      where: { productId: 'p1', isActive: true },
    });
  });

  it('creates the variant with the alert flag initialized from the stock', async () => {
    const { service, productVariant } = buildService();
    productVariant.create.mockResolvedValue(buildVariantRow({ stock: 4 }));

    const result = await service.create(ADMIN, { productId: 'p1', data: INPUT });

    expect(productVariant.create.mock.calls[0]?.[0]).toMatchObject({
      data: { productId: 'p1', isLowStockAlertSent: true },
    });
    expect(result.stockStatus).toBe(StockStatus.LOW);
  });

  it('leaves the alert flag unset above the threshold', async () => {
    const { service, productVariant } = buildService();

    await service.create(ADMIN, { productId: 'p1', data: { ...INPUT, stock: 50 } });

    expect(productVariant.create.mock.calls[0]?.[0]).toMatchObject({
      data: { isLowStockAlertSent: false },
    });
  });

  it('throws 409 on a duplicate sku', async () => {
    const { service, productVariant } = buildService();
    productVariant.create.mockRejectedValue(uniqueError());

    expectRpcError(
      await captureError(service.create(ADMIN, { productId: 'p1', data: INPUT })),
      HttpStatus.CONFLICT,
      SKU_TAKEN_MESSAGE,
    );
  });

  it('rethrows unexpected errors', async () => {
    const { service, productVariant } = buildService();
    const failure = new Error('boom');
    productVariant.create.mockRejectedValue(failure);

    await expect(service.create(ADMIN, { productId: 'p1', data: INPUT })).rejects.toBe(failure);
  });
});

describe('AdminVariantsService.update', () => {
  it('throws 404 when the variant does not belong to the product', async () => {
    const { service, productVariant } = buildService();
    productVariant.findFirst.mockResolvedValue(null);

    expectRpcError(
      await captureError(
        service.update(ADMIN, { productId: 'other', variantId: 'v1', data: { stock: 1 } }),
      ),
      HttpStatus.NOT_FOUND,
      VARIANT_NOT_FOUND_MESSAGE,
    );
    expect(productVariant.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'v1', productId: 'other' } }),
    );
    expect(productVariant.update).not.toHaveBeenCalled();
  });

  it('syncs the alerts when the stock changes', async () => {
    const { service, productVariant, syncAlerts } = buildService();
    productVariant.update.mockResolvedValue(buildVariantRow({ stock: 3 }));

    const result = await service.update(ADMIN, {
      productId: 'p1',
      variantId: 'v1',
      data: { stock: 3 },
    });

    expect(syncAlerts).toHaveBeenCalledWith(
      [{ variantId: 'v1', previousStock: 20, currentStock: 3 }],
      undefined,
      'corr-1',
    );
    expect(result.stockStatus).toBe(StockStatus.LOW);
  });

  it('does not sync the alerts when the stock is unchanged or not provided', async () => {
    const { service, syncAlerts } = buildService();

    await service.update(ADMIN, { productId: 'p1', variantId: 'v1', data: { stock: 20 } });
    await service.update(ADMIN, {
      productId: 'p1',
      variantId: 'v1',
      data: { colorName: 'Green', isActive: true },
    });

    expect(syncAlerts).not.toHaveBeenCalled();
  });

  it('throws 409 on a duplicate sku without syncing alerts', async () => {
    const { service, productVariant, syncAlerts } = buildService();
    productVariant.update.mockRejectedValue(uniqueError());

    expectRpcError(
      await captureError(
        service.update(ADMIN, { productId: 'p1', variantId: 'v1', data: { sku: 'DUP', stock: 1 } }),
      ),
      HttpStatus.CONFLICT,
      SKU_TAKEN_MESSAGE,
    );
    expect(syncAlerts).not.toHaveBeenCalled();
  });
});

describe('AdminVariantsService.update reactivation', () => {
  it('throws 409 when reactivating a variant on a product with the maximum of active variants', async () => {
    const { service, productVariant } = buildService();
    productVariant.findFirst.mockResolvedValue({
      ...buildVariantRow({ isActive: false }),
      product: { isActive: true },
    });
    productVariant.count.mockResolvedValue(CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT);
    const error = await captureError(
      service.update(ADMIN, { productId: 'p1', variantId: 'v1', data: { isActive: true } }),
    );
    expectRpcError(error, HttpStatus.CONFLICT, MAX_VARIANTS_MESSAGE);
    expect(productVariant.update).not.toHaveBeenCalled();
  });

  it('reactivates a variant when the product has a free slot', async () => {
    const { service, productVariant } = buildService();
    productVariant.findFirst.mockResolvedValue({
      ...buildVariantRow({ isActive: false }),
      product: { isActive: true },
    });
    await service.update(ADMIN, { productId: 'p1', variantId: 'v1', data: { isActive: true } });
    const [args] = productVariant.update.mock.calls[0] as [{ data: { isActive?: boolean } }];
    expect(args.data.isActive).toBe(true);
  });

  it('does not check the slots when the variant is already active', async () => {
    const { service, productVariant } = buildService();
    await service.update(ADMIN, { productId: 'p1', variantId: 'v1', data: { isActive: true } });
    expect(productVariant.count).not.toHaveBeenCalled();
  });
});

describe('AdminVariantsService.remove', () => {
  it('throws 404 when the variant is missing', async () => {
    const { service, productVariant } = buildService();
    productVariant.findFirst.mockResolvedValue(null);

    expectRpcError(
      await captureError(service.remove(ADMIN, { productId: 'p1', variantId: 'x' })),
      HttpStatus.NOT_FOUND,
      VARIANT_NOT_FOUND_MESSAGE,
    );
  });

  it('soft deletes the variant', async () => {
    const { service, productVariant } = buildService();
    productVariant.update.mockResolvedValue(buildVariantRow({ isActive: false }));

    const result = await service.remove(ADMIN, { productId: 'p1', variantId: 'v1' });

    expect(productVariant.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } }),
    );
    expect(result.isActive).toBe(false);
    expect(result.isPurchasable).toBe(false);
  });
});

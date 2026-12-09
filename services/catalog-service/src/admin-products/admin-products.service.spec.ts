import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { RpcException } from '@nestjs/microservices';
import {
  CATALOG_RULES,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type CreateProductPayload,
  ProductSort,
  Role,
  StockStatus,
} from '@visto/contracts';
import { FORBIDDEN_MESSAGE } from '@visto/nest-common';
import { buildProductRow, buildVariantRow } from '../../test/support/admin-rows.js';
import type { AdminProductRow } from './admin-product.mapper.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../products/products.service.js';
import { PRODUCT_SLUG_TAKEN_MESSAGE, SKU_TAKEN_MESSAGE } from './admin-products.constants.js';
import { AdminProductsService } from './admin-products.service.js';

const THRESHOLD = 10;
const ADMIN = { correlationId: 'c-1', userId: 'u-1', role: Role.ADMIN };
const CUSTOMER = { correlationId: 'c-1', userId: 'u-2', role: Role.CUSTOMER };
const LIST_PAYLOAD = { page: 2, pageSize: 5, sort: ProductSort.NEWEST };

const CREATE_PAYLOAD: CreateProductPayload = {
  name: 'Armazón Clásico',
  description: 'Frame',
  shape: FrameShape.ROUND,
  material: FrameMaterial.ACETATE,
  frameSize: FrameSize.M,
  lensWidth: 50,
  bridgeWidth: 20,
  templeLength: 140,
  frameWidth: 130,
  basePrice: 90000,
  variants: [
    { colorName: 'Black', colorHex: '#000000', sku: 'AC-1', stock: 5, images: [] },
    { colorName: 'Red', colorHex: '#FF0000', sku: 'AC-2', stock: 30, images: [] },
  ],
};

function uniqueError(): Error {
  return Object.assign(new Error('unique'), { code: 'P2002' });
}

function buildService() {
  const product = {
    findMany: jest.fn<(args: unknown) => Promise<unknown[]>>(),
    count: jest.fn<(args: unknown) => Promise<number>>(),
    findUnique: jest.fn<(args: unknown) => Promise<unknown>>(),
    findFirst: jest.fn<(args: unknown) => Promise<unknown>>(),
    create: jest.fn<(args: unknown) => Promise<AdminProductRow>>(),
    update: jest.fn<(args: unknown) => Promise<AdminProductRow>>(),
  };
  product.findMany.mockResolvedValue([]);
  product.findFirst.mockResolvedValue(null);
  product.create.mockResolvedValue(buildProductRow());
  product.update.mockResolvedValue(buildProductRow());
  const prisma = {
    product,
    $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
  } as unknown as PrismaService;
  const config = { get: jest.fn(() => THRESHOLD) };
  const service = new AdminProductsService(prisma, config as unknown as ConfigService<never, true>);
  return { service, product };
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

describe('AdminProductsService authorization', () => {
  it.each([
    ['list', (s: AdminProductsService) => s.list(CUSTOMER, LIST_PAYLOAD)],
    ['get', (s: AdminProductsService) => s.get(CUSTOMER, { id: 'p1' })],
    ['create', (s: AdminProductsService) => s.create(CUSTOMER, CREATE_PAYLOAD)],
    ['update', (s: AdminProductsService) => s.update(CUSTOMER, { id: 'p1', data: {} })],
    ['remove', (s: AdminProductsService) => s.remove(CUSTOMER, { id: 'p1' })],
  ])('rejects %s with 403 before touching the database', async (_name, call) => {
    const { service, product } = buildService();

    const error = await captureError(call(service));

    expectRpcError(error, HttpStatus.FORBIDDEN, FORBIDDEN_MESSAGE);
    expect(product.findMany).not.toHaveBeenCalled();
    expect(product.findUnique).not.toHaveBeenCalled();
    expect(product.create).not.toHaveBeenCalled();
    expect(product.update).not.toHaveBeenCalled();
  });
});

describe('AdminProductsService.list', () => {
  it('paginates with the admin where and returns mapped products', async () => {
    const { service, product } = buildService();
    product.findMany.mockResolvedValue([buildProductRow()]);
    product.count.mockResolvedValue(11);

    const result = await service.list(ADMIN, { ...LIST_PAYLOAD, stockStatus: StockStatus.OUT });

    expect(product.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
    expect(result.meta).toEqual({ page: 2, pageSize: 5, total: 11 });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.id).toBe('p1');
  });
});

describe('AdminProductsService.get', () => {
  it('returns the product', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue(buildProductRow());
    await expect(service.get(ADMIN, { id: 'p1' })).resolves.toMatchObject({ id: 'p1' });
  });

  it('throws 404 when missing', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue(null);
    expectRpcError(
      await captureError(service.get(ADMIN, { id: 'x' })),
      HttpStatus.NOT_FOUND,
      PRODUCT_NOT_FOUND_MESSAGE,
    );
  });
});

describe('AdminProductsService.create', () => {
  it('generates the slug from the name and seeds the alert flags', async () => {
    const { service, product } = buildService();

    await service.create(ADMIN, CREATE_PAYLOAD);

    const args = product.create.mock.calls[0]?.[0] as {
      data: {
        slug: string;
        isActive: boolean;
        model3dUrl: null;
        variants: { create: { isLowStockAlertSent: boolean }[] };
      };
    };
    expect(args.data.slug).toBe('armazon-clasico');
    expect(args.data.isActive).toBe(true);
    expect(args.data.model3dUrl).toBeNull();
    expect(args.data.variants.create.map((variant) => variant.isLowStockAlertSent)).toEqual([
      true,
      false,
    ]);
  });

  it('appends a numeric suffix on slug collisions', async () => {
    const { service, product } = buildService();
    product.findMany.mockResolvedValue([
      { slug: 'armazon-clasico' },
      { slug: 'armazon-clasico-2' },
      { slug: 'armazon-clasico-extra' },
    ]);

    await service.create(ADMIN, CREATE_PAYLOAD);

    expect(product.create.mock.calls[0]?.[0]).toMatchObject({
      data: { slug: 'armazon-clasico-3' },
    });
  });

  it('keeps generated suffixed slugs within the maximum length', async () => {
    const { service, product } = buildService();
    const longName = 'a'.repeat(300);
    const base = 'a'.repeat(CATALOG_RULES.SLUG_MAX_LENGTH);
    product.findMany.mockResolvedValue([{ slug: base }]);

    await service.create(ADMIN, { ...CREATE_PAYLOAD, name: longName });

    const args = product.create.mock.calls[0]?.[0] as { data: { slug: string } };
    expect(args.data.slug).toHaveLength(CATALOG_RULES.SLUG_MAX_LENGTH);
    expect(args.data.slug.endsWith('-2')).toBe(true);
  });

  it('falls back to a default slug when the name has no alphanumerics', async () => {
    const { service, product } = buildService();

    await service.create(ADMIN, { ...CREATE_PAYLOAD, name: '!!!' });

    expect(product.create.mock.calls[0]?.[0]).toMatchObject({ data: { slug: 'product' } });
  });

  it('uses an explicit slug when it is free', async () => {
    const { service, product } = buildService();

    await service.create(ADMIN, { ...CREATE_PAYLOAD, slug: 'custom' });

    expect(product.findMany).not.toHaveBeenCalled();
    expect(product.create.mock.calls[0]?.[0]).toMatchObject({ data: { slug: 'custom' } });
  });

  it('throws 409 for an explicit slug that already exists', async () => {
    const { service, product } = buildService();
    product.findFirst.mockResolvedValue({ id: 'other' });

    expectRpcError(
      await captureError(service.create(ADMIN, { ...CREATE_PAYLOAD, slug: 'taken' })),
      HttpStatus.CONFLICT,
      PRODUCT_SLUG_TAKEN_MESSAGE,
    );
    expect(product.create).not.toHaveBeenCalled();
  });

  it('throws 409 on a duplicate sku', async () => {
    const { service, product } = buildService();
    product.create.mockRejectedValue(uniqueError());

    expectRpcError(
      await captureError(service.create(ADMIN, CREATE_PAYLOAD)),
      HttpStatus.CONFLICT,
      SKU_TAKEN_MESSAGE,
    );
  });

  it('throws 409 for the slug when a concurrent insert took it', async () => {
    const { service, product } = buildService();
    product.create.mockRejectedValue(uniqueError());
    product.findFirst.mockResolvedValue({ id: 'other' });

    expectRpcError(
      await captureError(service.create(ADMIN, CREATE_PAYLOAD)),
      HttpStatus.CONFLICT,
      PRODUCT_SLUG_TAKEN_MESSAGE,
    );
  });

  it('rethrows unexpected errors', async () => {
    const { service, product } = buildService();
    const failure = new Error('boom');
    product.create.mockRejectedValue(failure);

    await expect(service.create(ADMIN, CREATE_PAYLOAD)).rejects.toBe(failure);
  });
});

describe('AdminProductsService.update', () => {
  it('throws 404 when the product is missing', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue(null);

    expectRpcError(
      await captureError(service.update(ADMIN, { id: 'x', data: { name: 'N' } })),
      HttpStatus.NOT_FOUND,
      PRODUCT_NOT_FOUND_MESSAGE,
    );
    expect(product.update).not.toHaveBeenCalled();
  });

  it('applies a partial update without checking an unchanged slug', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue({ id: 'p1', slug: 'aviator' });

    await service.update(ADMIN, { id: 'p1', data: { slug: 'aviator', isActive: true } });

    expect(product.findFirst).not.toHaveBeenCalled();
    expect(product.update.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 'p1' },
      data: { isActive: true, slug: 'aviator' },
    });
  });

  it('throws 409 when the new slug is taken', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue({ id: 'p1', slug: 'aviator' });
    product.findFirst.mockResolvedValue({ id: 'other' });

    expectRpcError(
      await captureError(service.update(ADMIN, { id: 'p1', data: { slug: 'taken' } })),
      HttpStatus.CONFLICT,
      PRODUCT_SLUG_TAKEN_MESSAGE,
    );
    expect(product.update).not.toHaveBeenCalled();
  });

  it('throws 409 when a concurrent update took the slug', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue({ id: 'p1', slug: 'aviator' });
    product.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'other' });
    product.update.mockRejectedValue(uniqueError());

    expectRpcError(
      await captureError(service.update(ADMIN, { id: 'p1', data: { slug: 'new' } })),
      HttpStatus.CONFLICT,
      PRODUCT_SLUG_TAKEN_MESSAGE,
    );
  });
});

describe('AdminProductsService.remove', () => {
  it('throws 404 when missing', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue(null);

    expectRpcError(
      await captureError(service.remove(ADMIN, { id: 'x' })),
      HttpStatus.NOT_FOUND,
      PRODUCT_NOT_FOUND_MESSAGE,
    );
  });

  it('soft deletes and stays idempotent', async () => {
    const { service, product } = buildService();
    product.findUnique.mockResolvedValue({ id: 'p1', slug: 'aviator' });
    product.update.mockResolvedValue(
      buildProductRow({ isActive: false, variants: [buildVariantRow()] }),
    );

    const first = await service.remove(ADMIN, { id: 'p1' });
    const second = await service.remove(ADMIN, { id: 'p1' });

    expect(first.isActive).toBe(false);
    expect(first.isPurchasable).toBe(false);
    expect(second.isActive).toBe(false);
    expect(product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } }),
    );
  });
});

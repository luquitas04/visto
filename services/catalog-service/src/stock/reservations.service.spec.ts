import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { CATALOG_RULES, ReservationStatus } from '@visto/contracts';
import { VARIANT_NOT_FOUND_MESSAGE } from '../admin-products/admin-products.constants.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ReservationsService } from './reservations.service.js';
import type { StockAlertEvent, StockAlertService } from './stock-alert.service.js';
import {
  INVALID_RESERVATION_MESSAGE,
  RESERVATION_ALREADY_CONFIRMED_MESSAGE,
  RESERVATION_ALREADY_RELEASED_MESSAGE,
  RESERVATION_NOT_FOUND_MESSAGE,
  STOCK_UNAVAILABLE_MESSAGE,
  TOO_MANY_ITEMS_MESSAGE,
} from './stock.constants.js';

const META = { correlationId: 'corr-1' };
const ORDER_ID = '10000000-0000-4000-8000-000000000001';
const LOW_EVENT: StockAlertEvent = {
  type: 'depleted',
  data: {
    variantId: '00000000-0000-4000-8000-00000000000a',
    productId: 'p',
    productName: 'P',
    sku: 'S',
  },
};

function uniqueError(): Error {
  return Object.assign(new Error('unique'), { code: 'P2002' });
}

function buildService() {
  const queryRaw = jest.fn<(...args: unknown[]) => Promise<{ stock: number }[]>>();
  const tx = {
    $queryRaw: queryRaw,
    stockReservation: {
      create: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({}),
      updateMany: jest.fn<(args: unknown) => Promise<{ count: number }>>(),
      findUnique: jest.fn<(args: unknown) => Promise<{ status: string } | null>>(),
    },
    stockReservationItem: {
      findMany: jest.fn<(args: unknown) => Promise<{ variantId: string; quantity: number }[]>>(),
    },
    productVariant: {
      update: jest.fn<(args: unknown) => Promise<{ stock: number }>>(),
    },
  };
  const prisma = {
    $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    stockReservation: {
      findUnique: jest.fn<(args: unknown) => Promise<{ status: string } | null>>(),
    },
    productVariant: {
      findMany: jest.fn<(args: unknown) => Promise<{ id: string }[]>>(),
    },
  };
  prisma.stockReservation.findUnique.mockResolvedValue(null);
  const syncAlerts = jest.fn<StockAlertService['syncAlerts']>().mockResolvedValue([]);
  const publishAlerts = jest.fn<StockAlertService['publishAlerts']>();
  const service = new ReservationsService(
    prisma as unknown as PrismaService,
    {
      syncAlerts,
      publishAlerts,
    } as unknown as StockAlertService,
  );
  return { service, tx, prisma, queryRaw, syncAlerts, publishAlerts };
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

describe('ReservationsService.reserve validation', () => {
  it.each([
    ['empty items', []],
    ['missing items', undefined],
    ['zero quantity', [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 0 }]],
    ['negative quantity', [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: -1 }]],
    ['fractional quantity', [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1.5 }]],
    [
      'non numeric quantity',
      [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: '2' }],
    ],
    ['missing variant id', [{ quantity: 1 }]],
    ['non uuid variant id', [{ variantId: 'not-a-uuid', quantity: 1 }]],
    [
      'quantity above the maximum stock',
      [
        {
          variantId: '00000000-0000-4000-8000-00000000000a',
          quantity: CATALOG_RULES.MAX_STOCK + 1,
        },
      ],
    ],
    ['null item', [null]],
  ])('rejects %s with 400 before touching the database', async (_name, items) => {
    const { service, prisma } = buildService();

    const error = await captureError(
      service.reserve(META, { orderId: ORDER_ID, items: items as never }),
    );

    expectRpcError(error, HttpStatus.BAD_REQUEST, INVALID_RESERVATION_MESSAGE);
    expect(prisma.stockReservation.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects more than the maximum number of items with 400', async () => {
    const { service, prisma } = buildService();
    const items = Array.from({ length: CATALOG_RULES.MAX_ITEMS_PER_RESERVATION + 1 }, (_, i) => ({
      variantId: `v${i}`,
      quantity: 1,
    }));

    expectRpcError(
      await captureError(service.reserve(META, { orderId: ORDER_ID, items })),
      HttpStatus.BAD_REQUEST,
      TOO_MANY_ITEMS_MESSAGE,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('ReservationsService order id validation', () => {
  it('rejects a non uuid order id on reserve with 400', async () => {
    const { service, prisma } = buildService();
    const error = await captureError(
      service.reserve(META, {
        orderId: 'order-1',
        items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 }],
      }),
    );
    expectRpcError(error, HttpStatus.BAD_REQUEST, INVALID_RESERVATION_MESSAGE);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(['release', 'confirm'] as const)(
    'answers 404 for a non uuid order id on %s',
    async (method) => {
      const { service, prisma } = buildService();
      const error = await captureError(service[method](META, { orderId: 'order-1' }));
      expectRpcError(error, HttpStatus.NOT_FOUND, RESERVATION_NOT_FOUND_MESSAGE);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );
});

describe('ReservationsService.reserve', () => {
  it.each([
    ['RESERVED', ReservationStatus.RESERVED],
    ['RELEASED', ReservationStatus.RELEASED],
    ['CONFIRMED', ReservationStatus.CONFIRMED],
  ])('returns the existing %s reservation without changing anything', async (status, expected) => {
    const { service, prisma } = buildService();
    prisma.stockReservation.findUnique.mockResolvedValue({ status });

    const result = await service.reserve(META, {
      orderId: ORDER_ID,
      items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 }],
    });

    expect(result).toEqual({ orderId: ORDER_ID, status: expected });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('decrements the items sorted by variant id, merging duplicates, and creates the reservation', async () => {
    const { service, tx, queryRaw, publishAlerts, syncAlerts } = buildService();
    queryRaw.mockResolvedValueOnce([{ stock: 7 }]).mockResolvedValueOnce([{ stock: 1 }]);
    syncAlerts.mockResolvedValue([LOW_EVENT]);

    const result = await service.reserve(META, {
      orderId: ORDER_ID,
      items: [
        { variantId: '00000000-0000-4000-8000-00000000000b', quantity: 1 },
        { variantId: '00000000-0000-4000-8000-00000000000a', quantity: 2 },
        { variantId: '00000000-0000-4000-8000-00000000000b', quantity: 2 },
      ],
    });

    expect(result).toEqual({ orderId: ORDER_ID, status: ReservationStatus.RESERVED });
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(queryRaw.mock.calls[0]?.slice(1)).toEqual([
      2,
      '00000000-0000-4000-8000-00000000000a',
      2,
    ]);
    expect(queryRaw.mock.calls[1]?.slice(1)).toEqual([
      3,
      '00000000-0000-4000-8000-00000000000b',
      3,
    ]);
    expect(tx.stockReservation.create).toHaveBeenCalledWith({
      data: {
        orderId: ORDER_ID,
        status: 'RESERVED',
        items: {
          create: [
            { variantId: '00000000-0000-4000-8000-00000000000a', quantity: 2 },
            { variantId: '00000000-0000-4000-8000-00000000000b', quantity: 3 },
          ],
        },
      },
    });
    expect(syncAlerts).toHaveBeenCalledWith(
      [
        { variantId: '00000000-0000-4000-8000-00000000000a', previousStock: 9, currentStock: 7 },
        { variantId: '00000000-0000-4000-8000-00000000000b', previousStock: 4, currentStock: 1 },
      ],
      tx,
      'corr-1',
    );
    expect(publishAlerts).toHaveBeenCalledWith([LOW_EVENT], 'corr-1');
  });

  it('maps a missing variant to 404 after the rollback', async () => {
    const { service, queryRaw, prisma, tx, publishAlerts } = buildService();
    queryRaw.mockResolvedValue([]);
    prisma.productVariant.findMany.mockResolvedValue([
      { id: '00000000-0000-4000-8000-00000000000a' },
    ]);

    const error = await captureError(
      service.reserve(META, {
        orderId: ORDER_ID,
        items: [
          { variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 },
          { variantId: '00000000-0000-4000-8000-00000000000b', quantity: 1 },
        ],
      }),
    );

    expectRpcError(error, HttpStatus.NOT_FOUND, VARIANT_NOT_FOUND_MESSAGE);
    expect(tx.stockReservation.create).not.toHaveBeenCalled();
    expect(publishAlerts).not.toHaveBeenCalled();
  });

  it('maps an unavailable variant to 409', async () => {
    const { service, queryRaw, prisma } = buildService();
    queryRaw.mockResolvedValue([]);
    prisma.productVariant.findMany.mockResolvedValue([
      { id: '00000000-0000-4000-8000-00000000000a' },
    ]);

    expectRpcError(
      await captureError(
        service.reserve(META, {
          orderId: ORDER_ID,
          items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 5 }],
        }),
      ),
      HttpStatus.CONFLICT,
      STOCK_UNAVAILABLE_MESSAGE,
    );
  });

  it('aborts the whole transaction when a later item is short', async () => {
    const { service, queryRaw, prisma, tx } = buildService();
    queryRaw.mockResolvedValueOnce([{ stock: 5 }]).mockResolvedValueOnce([]);
    prisma.productVariant.findMany.mockResolvedValue([
      { id: '00000000-0000-4000-8000-00000000000a' },
      { id: '00000000-0000-4000-8000-00000000000b' },
    ]);

    expectRpcError(
      await captureError(
        service.reserve(META, {
          orderId: ORDER_ID,
          items: [
            { variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 },
            { variantId: '00000000-0000-4000-8000-00000000000b', quantity: 1 },
          ],
        }),
      ),
      HttpStatus.CONFLICT,
      STOCK_UNAVAILABLE_MESSAGE,
    );
    expect(tx.stockReservation.create).not.toHaveBeenCalled();
  });

  it('returns the reservation created by a concurrent call when the shortage hides it', async () => {
    const { service, queryRaw, prisma } = buildService();
    queryRaw.mockResolvedValue([]);
    prisma.stockReservation.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 'RESERVED' });

    const result = await service.reserve(META, {
      orderId: ORDER_ID,
      items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 }],
    });

    expect(result).toEqual({ orderId: ORDER_ID, status: ReservationStatus.RESERVED });
    expect(prisma.productVariant.findMany).not.toHaveBeenCalled();
  });

  it('returns the existing reservation after a duplicate order id', async () => {
    const { service, queryRaw, tx, prisma } = buildService();
    queryRaw.mockResolvedValue([{ stock: 3 }]);
    tx.stockReservation.create.mockRejectedValue(uniqueError());
    prisma.stockReservation.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 'RESERVED' });

    const result = await service.reserve(META, {
      orderId: ORDER_ID,
      items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 }],
    });

    expect(result).toEqual({ orderId: ORDER_ID, status: ReservationStatus.RESERVED });
  });

  it('rethrows a unique violation when no reservation exists', async () => {
    const { service, queryRaw, tx } = buildService();
    queryRaw.mockResolvedValue([{ stock: 3 }]);
    const failure = uniqueError();
    tx.stockReservation.create.mockRejectedValue(failure);

    await expect(
      service.reserve(META, {
        orderId: ORDER_ID,
        items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 }],
      }),
    ).rejects.toBe(failure);
  });

  it('rethrows unexpected errors', async () => {
    const { service, queryRaw } = buildService();
    const failure = new Error('boom');
    queryRaw.mockRejectedValue(failure);

    await expect(
      service.reserve(META, {
        orderId: ORDER_ID,
        items: [{ variantId: '00000000-0000-4000-8000-00000000000a', quantity: 1 }],
      }),
    ).rejects.toBe(failure);
  });
});

describe('ReservationsService.release', () => {
  it('throws 404 when the reservation does not exist', async () => {
    const { service, tx } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 0 });
    tx.stockReservation.findUnique.mockResolvedValue(null);

    expectRpcError(
      await captureError(service.release(META, { orderId: ORDER_ID })),
      HttpStatus.NOT_FOUND,
      RESERVATION_NOT_FOUND_MESSAGE,
    );
  });

  it('is idempotent when the reservation is already released', async () => {
    const { service, tx, publishAlerts } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 0 });
    tx.stockReservation.findUnique.mockResolvedValue({ status: 'RELEASED' });

    const result = await service.release(META, { orderId: ORDER_ID });

    expect(result).toEqual({ orderId: ORDER_ID, status: ReservationStatus.RELEASED });
    expect(tx.productVariant.update).not.toHaveBeenCalled();
    expect(publishAlerts).not.toHaveBeenCalled();
  });

  it('throws 409 when the reservation was confirmed', async () => {
    const { service, tx } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 0 });
    tx.stockReservation.findUnique.mockResolvedValue({ status: 'CONFIRMED' });

    expectRpcError(
      await captureError(service.release(META, { orderId: ORDER_ID })),
      HttpStatus.CONFLICT,
      RESERVATION_ALREADY_CONFIRMED_MESSAGE,
    );
  });

  it('claims the reservation, restocks sorted items and syncs the alerts', async () => {
    const { service, tx, syncAlerts, publishAlerts } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 1 });
    tx.stockReservationItem.findMany.mockResolvedValue([
      { variantId: '00000000-0000-4000-8000-00000000000b', quantity: 2 },
      { variantId: '00000000-0000-4000-8000-00000000000a', quantity: 3 },
    ]);
    tx.productVariant.update
      .mockResolvedValueOnce({ stock: 12 })
      .mockResolvedValueOnce({ stock: 5 });
    syncAlerts.mockResolvedValue([LOW_EVENT]);

    const result = await service.release(META, { orderId: ORDER_ID });

    expect(result).toEqual({ orderId: ORDER_ID, status: ReservationStatus.RELEASED });
    expect(tx.stockReservation.updateMany).toHaveBeenCalledWith({
      where: { orderId: ORDER_ID, status: 'RESERVED' },
      data: { status: 'RELEASED' },
    });
    expect(tx.productVariant.update.mock.calls[0]?.[0]).toMatchObject({
      where: { id: '00000000-0000-4000-8000-00000000000a' },
      data: { stock: { increment: 3 } },
    });
    expect(syncAlerts).toHaveBeenCalledWith(
      [
        { variantId: '00000000-0000-4000-8000-00000000000a', previousStock: 9, currentStock: 12 },
        { variantId: '00000000-0000-4000-8000-00000000000b', previousStock: 3, currentStock: 5 },
      ],
      tx,
      'corr-1',
    );
    expect(publishAlerts).toHaveBeenCalledWith([LOW_EVENT], 'corr-1');
  });
});

describe('ReservationsService.confirm', () => {
  it('throws 404 when the reservation does not exist', async () => {
    const { service, tx } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 0 });
    tx.stockReservation.findUnique.mockResolvedValue(null);

    expectRpcError(
      await captureError(service.confirm(META, { orderId: ORDER_ID })),
      HttpStatus.NOT_FOUND,
      RESERVATION_NOT_FOUND_MESSAGE,
    );
  });

  it('is idempotent when the reservation is already confirmed', async () => {
    const { service, tx } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 0 });
    tx.stockReservation.findUnique.mockResolvedValue({ status: 'CONFIRMED' });

    expect(await service.confirm(META, { orderId: ORDER_ID })).toEqual({
      orderId: ORDER_ID,
      status: ReservationStatus.CONFIRMED,
    });
  });

  it('throws 409 when the reservation was released', async () => {
    const { service, tx } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 0 });
    tx.stockReservation.findUnique.mockResolvedValue({ status: 'RELEASED' });

    expectRpcError(
      await captureError(service.confirm(META, { orderId: ORDER_ID })),
      HttpStatus.CONFLICT,
      RESERVATION_ALREADY_RELEASED_MESSAGE,
    );
  });

  it('claims a reserved reservation without touching the stock', async () => {
    const { service, tx, syncAlerts } = buildService();
    tx.stockReservation.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.confirm(META, { orderId: ORDER_ID });

    expect(result).toEqual({ orderId: ORDER_ID, status: ReservationStatus.CONFIRMED });
    expect(tx.stockReservation.updateMany).toHaveBeenCalledWith({
      where: { orderId: ORDER_ID, status: 'RESERVED' },
      data: { status: 'CONFIRMED' },
    });
    expect(tx.productVariant.update).not.toHaveBeenCalled();
    expect(syncAlerts).not.toHaveBeenCalled();
  });
});

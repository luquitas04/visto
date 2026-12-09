import { jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service.js';
import { StockAlertService } from './stock-alert.service.js';
import type { StockEventsPublisher } from './stock-events.publisher.js';

const THRESHOLD = 10;

interface VariantRow {
  id: string;
  sku: string;
  productId: string;
  isLowStockAlertSent: boolean;
  product: { name: string };
}

function buildRow(isLowStockAlertSent: boolean): VariantRow {
  return {
    id: 'v1',
    sku: 'AV-1',
    productId: 'p1',
    isLowStockAlertSent,
    product: { name: 'Aviator' },
  };
}

function buildService(row: VariantRow | null) {
  const productVariant = {
    findMany: jest.fn<(args: unknown) => Promise<VariantRow[]>>(),
    updateMany: jest.fn<(args: unknown) => Promise<{ count: number }>>(),
  };
  productVariant.findMany.mockResolvedValue(row ? [row] : []);
  productVariant.updateMany.mockResolvedValue({ count: 1 });
  const publisher = { publishLowStockReached: jest.fn(), publishDepleted: jest.fn() };
  const config = { get: jest.fn(() => THRESHOLD) };
  const prisma = { productVariant } as unknown as PrismaService;
  const service = new StockAlertService(
    prisma,
    config as unknown as ConfigService<never, true>,
    publisher as unknown as StockEventsPublisher,
  );
  return { service, productVariant, publisher, prisma };
}

const change = (previousStock: number, currentStock: number) => ({
  variantId: 'v1',
  previousStock,
  currentStock,
});

describe('StockAlertService.syncAlerts', () => {
  it('does nothing without changes', async () => {
    const { service, productVariant } = buildService(buildRow(false));
    await expect(service.syncAlerts([])).resolves.toEqual([]);
    expect(productVariant.findMany).not.toHaveBeenCalled();
  });

  it('skips changes for unknown variants', async () => {
    const { service, productVariant, publisher } = buildService(null);
    await expect(service.syncAlerts([change(20, 3)])).resolves.toEqual([]);
    expect(productVariant.updateMany).not.toHaveBeenCalled();
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();
  });

  it('sets the flag and publishes a low stock alert when crossing the threshold', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(false));

    const events = await service.syncAlerts([change(20, 5)], undefined, 'corr-1');

    expect(productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', isLowStockAlertSent: false },
      data: { isLowStockAlertSent: true },
    });
    const data = {
      variantId: 'v1',
      productId: 'p1',
      productName: 'Aviator',
      sku: 'AV-1',
      stock: 5,
      threshold: THRESHOLD,
    };
    expect(events).toEqual([{ type: 'low', data }]);
    expect(publisher.publishLowStockReached).toHaveBeenCalledWith(data, 'corr-1');
    expect(publisher.publishDepleted).not.toHaveBeenCalled();
  });

  it('does not alert again while the stock stays low', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(true));

    await expect(service.syncAlerts([change(5, 3)])).resolves.toEqual([]);

    expect(productVariant.updateMany).not.toHaveBeenCalled();
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();
  });

  it('re-arms the flag after a restock without publishing', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(true));

    await expect(service.syncAlerts([change(3, 50)])).resolves.toEqual([]);

    expect(productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', isLowStockAlertSent: true },
      data: { isLowStockAlertSent: false },
    });
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();
  });

  it('does nothing when the stock stays above the threshold', async () => {
    const { service, productVariant } = buildService(buildRow(false));
    await expect(service.syncAlerts([change(20, 30)])).resolves.toEqual([]);
    expect(productVariant.updateMany).not.toHaveBeenCalled();
  });

  it('alerts low again after a re-arm and a new drop', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(true));
    await service.syncAlerts([change(3, 50)]);

    productVariant.findMany.mockResolvedValue([buildRow(false)]);
    await service.syncAlerts([change(50, 4)]);

    expect(publisher.publishLowStockReached).toHaveBeenCalledTimes(1);
  });

  it('publishes only depleted and sets the flag when going to zero from above the threshold', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(false));

    const events = await service.syncAlerts([change(20, 0)]);

    expect(productVariant.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', isLowStockAlertSent: false },
      data: { isLowStockAlertSent: true },
    });
    expect(events).toEqual([
      {
        type: 'depleted',
        data: { variantId: 'v1', productId: 'p1', productName: 'Aviator', sku: 'AV-1' },
      },
    ]);
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();
    expect(publisher.publishDepleted).toHaveBeenCalledTimes(1);
  });

  it('publishes depleted when already flagged as low', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(true));

    await service.syncAlerts([change(4, 0)]);

    expect(productVariant.updateMany).not.toHaveBeenCalled();
    expect(publisher.publishDepleted).toHaveBeenCalledTimes(1);
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();
  });

  it('does not publish depleted when the stock was already zero', async () => {
    const { service, publisher } = buildService(buildRow(true));
    await service.syncAlerts([change(0, 0)]);
    expect(publisher.publishDepleted).not.toHaveBeenCalled();
  });

  it('skips the low alert when another writer already set the flag', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(false));
    productVariant.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.syncAlerts([change(20, 5)])).resolves.toEqual([]);
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();
  });

  it('uses the given transaction and defers publishing to the caller', async () => {
    const { service, productVariant, publisher } = buildService(buildRow(false));
    const txVariant = {
      findMany: jest
        .fn<(args: unknown) => Promise<VariantRow[]>>()
        .mockResolvedValue([buildRow(false)]),
      updateMany: jest.fn<(args: unknown) => Promise<{ count: number }>>().mockResolvedValue({
        count: 1,
      }),
    };
    const tx = { productVariant: txVariant };

    const events = await service.syncAlerts(
      [change(20, 5)],
      tx as unknown as Parameters<StockAlertService['syncAlerts']>[1],
    );

    expect(events).toHaveLength(1);
    expect(txVariant.updateMany).toHaveBeenCalledTimes(1);
    expect(productVariant.findMany).not.toHaveBeenCalled();
    expect(publisher.publishLowStockReached).not.toHaveBeenCalled();

    service.publishAlerts(events, 'corr-2');
    expect(publisher.publishLowStockReached).toHaveBeenCalledWith(events[0]?.data, 'corr-2');
  });
});

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { StockDepletedData, StockLowReachedData } from '@visto/contracts';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StockEventsPublisher } from './stock-events.publisher.js';

export interface StockChange {
  variantId: string;
  previousStock: number;
  currentStock: number;
}

export type StockAlertEvent =
  { type: 'low'; data: StockLowReachedData } | { type: 'depleted'; data: StockDepletedData };

@Injectable()
export class StockAlertService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly publisher: StockEventsPublisher,
  ) {}

  async syncAlerts(
    changes: StockChange[],
    tx?: Prisma.TransactionClient,
    correlationId?: string,
  ): Promise<StockAlertEvent[]> {
    if (changes.length === 0) {
      return [];
    }
    const client = tx ?? this.prisma;
    const threshold = this.config.get('LOW_STOCK_THRESHOLD', { infer: true });
    const rows = await client.productVariant.findMany({
      where: { id: { in: changes.map((change) => change.variantId) } },
      select: {
        id: true,
        sku: true,
        productId: true,
        isLowStockAlertSent: true,
        product: { select: { name: true } },
      },
    });
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const events: StockAlertEvent[] = [];

    for (const change of changes) {
      const row = rowsById.get(change.variantId);
      if (!row) {
        continue;
      }
      const { currentStock, previousStock } = change;
      const isLow = currentStock <= threshold;
      const wasFlagged = row.isLowStockAlertSent;
      const base = {
        variantId: row.id,
        productId: row.productId,
        productName: row.product.name,
        sku: row.sku,
      };

      if (!isLow && wasFlagged) {
        await client.productVariant.updateMany({
          where: { id: row.id, isLowStockAlertSent: true },
          data: { isLowStockAlertSent: false },
        });
      }
      if (isLow && !wasFlagged) {
        const { count } = await client.productVariant.updateMany({
          where: { id: row.id, isLowStockAlertSent: false },
          data: { isLowStockAlertSent: true },
        });
        if (count > 0 && currentStock > 0) {
          events.push({ type: 'low', data: { ...base, stock: currentStock, threshold } });
        }
      }
      if (previousStock > 0 && currentStock === 0) {
        events.push({ type: 'depleted', data: base });
      }
    }

    if (!tx) {
      this.publishAlerts(events, correlationId);
    }
    return events;
  }

  publishAlerts(events: StockAlertEvent[], correlationId?: string): void {
    for (const event of events) {
      if (event.type === 'low') {
        this.publisher.publishLowStockReached(event.data, correlationId);
      } else {
        this.publisher.publishDepleted(event.data, correlationId);
      }
    }
  }
}

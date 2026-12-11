import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CATALOG_RULES,
  type ConfirmStockPayload,
  type MessageMeta,
  type ReleaseStockPayload,
  ReservationStatus,
  type ReserveStockPayload,
  type StockItem,
  type StockReservationResult,
} from '@visto/contracts';
import { createRpcError } from '@visto/nest-common';
import {
  VARIANT_NOT_FOUND_MESSAGE,
  isUniqueConstraintError,
} from '../admin-products/admin-products.constants.js';
import { ReservationStatus as DbReservationStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  StockAlertService,
  type StockAlertEvent,
  type StockChange,
} from './stock-alert.service.js';
import {
  INVALID_RESERVATION_MESSAGE,
  RESERVATION_ALREADY_CONFIRMED_MESSAGE,
  RESERVATION_ALREADY_RELEASED_MESSAGE,
  RESERVATION_NOT_FOUND_MESSAGE,
  STOCK_UNAVAILABLE_MESSAGE,
  TOO_MANY_ITEMS_MESSAGE,
  isUuid,
} from './stock.constants.js';

type ClaimTarget = typeof DbReservationStatus.RELEASED | typeof DbReservationStatus.CONFIRMED;

interface ClaimOutcome {
  isClaimed: boolean;
  status: DbReservationStatus | null;
  events: StockAlertEvent[];
}

const LOST_CLAIM_MESSAGES: Record<ClaimTarget, string> = {
  RELEASED: RESERVATION_ALREADY_CONFIRMED_MESSAGE,
  CONFIRMED: RESERVATION_ALREADY_RELEASED_MESSAGE,
};

const STATUS_BY_DB_STATUS: Record<DbReservationStatus, ReservationStatus> = {
  RESERVED: ReservationStatus.RESERVED,
  RELEASED: ReservationStatus.RELEASED,
  CONFIRMED: ReservationStatus.CONFIRMED,
};

class StockShortageError extends Error {}

function compareByVariantId(left: StockItem, right: StockItem): number {
  if (left.variantId === right.variantId) {
    return 0;
  }
  return left.variantId < right.variantId ? -1 : 1;
}

function isValidQuantity(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= CATALOG_RULES.MAX_STOCK
  );
}

function normalizeItems(items: StockItem[] | undefined): StockItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw createRpcError(HttpStatus.BAD_REQUEST, INVALID_RESERVATION_MESSAGE);
  }
  if (items.length > CATALOG_RULES.MAX_ITEMS_PER_RESERVATION) {
    throw createRpcError(HttpStatus.BAD_REQUEST, TOO_MANY_ITEMS_MESSAGE);
  }
  const quantities = new Map<string, number>();
  for (const item of items) {
    if (!isUuid(item?.variantId) || !isValidQuantity(item.quantity)) {
      throw createRpcError(HttpStatus.BAD_REQUEST, INVALID_RESERVATION_MESSAGE);
    }
    quantities.set(item.variantId, (quantities.get(item.variantId) ?? 0) + item.quantity);
  }
  return [...quantities].map(([variantId, quantity]) => ({ variantId, quantity }));
}

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockAlerts: StockAlertService,
  ) {}

  async reserve(
    meta: MessageMeta,
    { orderId, items }: ReserveStockPayload,
  ): Promise<StockReservationResult> {
    if (!isUuid(orderId)) {
      throw createRpcError(HttpStatus.BAD_REQUEST, INVALID_RESERVATION_MESSAGE);
    }
    const merged = normalizeItems(items).sort(compareByVariantId);
    const existing = await this.findStatus(orderId);
    if (existing) {
      return this.toResult(orderId, existing);
    }
    try {
      const events = await this.prisma.$transaction((tx) =>
        this.reserveInTransaction(tx, orderId, merged, meta.correlationId),
      );
      this.stockAlerts.publishAlerts(events, meta.correlationId);
      return { orderId, status: ReservationStatus.RESERVED };
    } catch (error) {
      if (error instanceof StockShortageError) {
        return this.resolveShortage(orderId, merged);
      }
      if (isUniqueConstraintError(error)) {
        const concurrent = await this.findStatus(orderId);
        if (concurrent) {
          return this.toResult(orderId, concurrent);
        }
      }
      throw error;
    }
  }

  release(meta: MessageMeta, { orderId }: ReleaseStockPayload): Promise<StockReservationResult> {
    return this.transition(orderId, DbReservationStatus.RELEASED, meta.correlationId);
  }

  confirm(meta: MessageMeta, { orderId }: ConfirmStockPayload): Promise<StockReservationResult> {
    return this.transition(orderId, DbReservationStatus.CONFIRMED, meta.correlationId);
  }

  private async reserveInTransaction(
    tx: Prisma.TransactionClient,
    orderId: string,
    items: StockItem[],
    correlationId: string,
  ): Promise<StockAlertEvent[]> {
    const changes: StockChange[] = [];
    for (const { variantId, quantity } of items) {
      const rows = await tx.$queryRaw<{ stock: number }[]>`
        UPDATE product_variants v
        SET stock = v.stock - ${quantity}::int, updated_at = now()
        FROM products p
        WHERE v.id = ${variantId}::uuid
          AND p.id = v.product_id
          AND v.is_active
          AND p.is_active
          AND v.stock >= ${quantity}::int
        RETURNING v.stock`;
      const row = rows[0];
      if (!row) {
        throw new StockShortageError();
      }
      changes.push({ variantId, previousStock: row.stock + quantity, currentStock: row.stock });
    }
    await tx.stockReservation.create({
      data: {
        orderId,
        status: DbReservationStatus.RESERVED,
        items: { create: items.map(({ variantId, quantity }) => ({ variantId, quantity })) },
      },
    });
    return this.stockAlerts.syncAlerts(changes, tx, correlationId);
  }

  private async resolveShortage(
    orderId: string,
    items: StockItem[],
  ): Promise<StockReservationResult> {
    const concurrent = await this.findStatus(orderId);
    if (concurrent) {
      return this.toResult(orderId, concurrent);
    }
    const rows = await this.prisma.productVariant.findMany({
      where: { id: { in: items.map((item) => item.variantId) } },
      select: { id: true },
    });
    if (rows.length < items.length) {
      throw createRpcError(HttpStatus.NOT_FOUND, VARIANT_NOT_FOUND_MESSAGE);
    }
    throw createRpcError(HttpStatus.CONFLICT, STOCK_UNAVAILABLE_MESSAGE);
  }

  private async transition(
    orderId: string,
    target: ClaimTarget,
    correlationId: string,
  ): Promise<StockReservationResult> {
    if (!isUuid(orderId)) {
      throw createRpcError(HttpStatus.NOT_FOUND, RESERVATION_NOT_FOUND_MESSAGE);
    }
    const outcome = await this.prisma.$transaction((tx) =>
      this.claimInTransaction(tx, orderId, target, correlationId),
    );
    if (outcome.isClaimed) {
      this.stockAlerts.publishAlerts(outcome.events, correlationId);
      return this.toResult(orderId, target);
    }
    if (!outcome.status) {
      throw createRpcError(HttpStatus.NOT_FOUND, RESERVATION_NOT_FOUND_MESSAGE);
    }
    if (outcome.status !== target) {
      throw createRpcError(HttpStatus.CONFLICT, LOST_CLAIM_MESSAGES[target]);
    }
    return this.toResult(orderId, target);
  }

  private async claimInTransaction(
    tx: Prisma.TransactionClient,
    orderId: string,
    target: ClaimTarget,
    correlationId: string,
  ): Promise<ClaimOutcome> {
    const { count } = await tx.stockReservation.updateMany({
      where: { orderId, status: DbReservationStatus.RESERVED },
      data: { status: target },
    });
    if (count === 0) {
      const current = await tx.stockReservation.findUnique({
        where: { orderId },
        select: { status: true },
      });
      return { isClaimed: false, status: current?.status ?? null, events: [] };
    }
    if (target === DbReservationStatus.CONFIRMED) {
      return { isClaimed: true, status: target, events: [] };
    }
    const events = await this.restock(tx, orderId, correlationId);
    return { isClaimed: true, status: target, events };
  }

  private async restock(
    tx: Prisma.TransactionClient,
    orderId: string,
    correlationId: string,
  ): Promise<StockAlertEvent[]> {
    const items = await tx.stockReservationItem.findMany({
      where: { reservation: { orderId } },
      select: { variantId: true, quantity: true },
    });
    const changes: StockChange[] = [];
    for (const { variantId, quantity } of items.sort(compareByVariantId)) {
      const row = await tx.productVariant.update({
        where: { id: variantId },
        data: { stock: { increment: quantity } },
        select: { stock: true },
      });
      changes.push({ variantId, previousStock: row.stock - quantity, currentStock: row.stock });
    }
    return this.stockAlerts.syncAlerts(changes, tx, correlationId);
  }

  private async findStatus(orderId: string): Promise<DbReservationStatus | null> {
    const row = await this.prisma.stockReservation.findUnique({
      where: { orderId },
      select: { status: true },
    });
    return row?.status ?? null;
  }

  private toResult(orderId: string, status: DbReservationStatus): StockReservationResult {
    return { orderId, status: STATUS_BY_DB_STATUS[status] };
  }
}

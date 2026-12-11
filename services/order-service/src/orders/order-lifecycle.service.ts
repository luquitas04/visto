import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  Role,
  isRpcErrorBody,
  type MessageMeta,
  type OrderCancelReason,
} from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import { CartClient } from '../clients/cart-client.service.js';
import { CatalogClient } from '../clients/catalog-client.service.js';
import { OrderStatus as DbOrderStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CANCEL_REASON_TO_DB } from './order.mapper.js';

export enum LifecycleOutcome {
  TRANSITIONED = 'TRANSITIONED',
  ALREADY_APPLIED = 'ALREADY_APPLIED',
  IGNORED = 'IGNORED',
  NOT_FOUND = 'NOT_FOUND',
  SETTLED = 'SETTLED',
}

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const SETTLEABLE_STATUSES = [
  DbOrderStatus.PAID,
  DbOrderStatus.SHIPPED,
  DbOrderStatus.CANCELLED,
];

interface OrderOwner {
  userId: string;
}

function buildMeta(correlationId: string, userId: string): MessageMeta {
  return { correlationId, userId, role: Role.CUSTOMER };
}

function getRemoteStatus(error: unknown): number | null {
  if (error instanceof RpcException) {
    const body = error.getError();
    return isRpcErrorBody(body) ? body.statusCode : null;
  }
  return null;
}

@Injectable()
export class OrderLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogClient,
    private readonly cart: CartClient,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(OrderLifecycleService.name);
  }

  async markPaid(orderId: string, correlationId: string): Promise<LifecycleOutcome> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, status: DbOrderStatus.PENDING_PAYMENT },
      data: { status: DbOrderStatus.PAID, paidAt: new Date() },
    });
    if (count === 0) {
      return this.resolvePaidNoOp(orderId, correlationId);
    }
    const order = await this.findOwner(orderId);
    if (!order) {
      return LifecycleOutcome.NOT_FOUND;
    }
    const meta = buildMeta(correlationId, order.userId);
    await this.runRequired('confirm stock', orderId, correlationId, () =>
      this.catalog.confirmStock({ orderId }, meta),
    );
    await this.clearCartBestEffort(orderId, meta);
    await this.markSettled(orderId);
    return LifecycleOutcome.TRANSITIONED;
  }

  async cancel(
    orderId: string,
    reason: OrderCancelReason,
    correlationId: string,
  ): Promise<LifecycleOutcome> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, status: DbOrderStatus.PENDING_PAYMENT },
      data: {
        status: DbOrderStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: CANCEL_REASON_TO_DB[reason],
      },
    });
    if (count === 0) {
      return this.resolveNoOp(orderId, DbOrderStatus.CANCELLED, correlationId);
    }
    const order = await this.findOwner(orderId);
    if (!order) {
      return LifecycleOutcome.NOT_FOUND;
    }
    const meta = buildMeta(correlationId, order.userId);
    await this.runRequired('release stock', orderId, correlationId, () =>
      this.catalog.releaseStock({ orderId }, meta),
    );
    await this.markSettled(orderId);
    return LifecycleOutcome.TRANSITIONED;
  }

  async markShipped(orderId: string): Promise<LifecycleOutcome> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, status: DbOrderStatus.PAID },
      data: { status: DbOrderStatus.SHIPPED, shippedAt: new Date() },
    });
    if (count > 0) {
      return LifecycleOutcome.TRANSITIONED;
    }
    const current = await this.findStatus(orderId);
    if (current === null) {
      return LifecycleOutcome.NOT_FOUND;
    }
    return current === DbOrderStatus.SHIPPED
      ? LifecycleOutcome.ALREADY_APPLIED
      : LifecycleOutcome.IGNORED;
  }

  async settle(orderId: string, correlationId: string): Promise<LifecycleOutcome> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { userId: true, status: true, sideEffectsSettledAt: true },
    });
    if (!order) {
      return LifecycleOutcome.NOT_FOUND;
    }
    if (order.sideEffectsSettledAt) {
      return LifecycleOutcome.ALREADY_APPLIED;
    }
    if (order.status === DbOrderStatus.PENDING_PAYMENT) {
      return LifecycleOutcome.IGNORED;
    }
    const meta = buildMeta(correlationId, order.userId);
    const isCancelled = order.status === DbOrderStatus.CANCELLED;
    const action = isCancelled ? 'release stock' : 'confirm stock';
    try {
      await this.runRequired(action, orderId, correlationId, () =>
        isCancelled
          ? this.catalog.releaseStock({ orderId }, meta)
          : this.catalog.confirmStock({ orderId }, meta),
      );
    } catch (error) {
      const status = getRemoteStatus(error);
      if (status !== HTTP_CONFLICT && status !== HTTP_NOT_FOUND) {
        throw error;
      }
      this.logger.error(
        { orderId, correlationId, statusCode: status },
        `Unrecoverable stock inconsistency while trying to ${action}; marking order as settled`,
      );
    }
    await this.markSettled(orderId);
    return LifecycleOutcome.SETTLED;
  }

  async findUnsettledOrderIds(olderThan: Date, limit: number): Promise<string[]> {
    const orders = await this.prisma.order.findMany({
      where: {
        status: { in: SETTLEABLE_STATUSES },
        sideEffectsSettledAt: null,
        updatedAt: { lt: olderThan },
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    return orders.map((order) => order.id);
  }

  private async resolvePaidNoOp(
    orderId: string,
    correlationId: string,
  ): Promise<LifecycleOutcome> {
    const current = await this.findStatus(orderId);
    if (current === null) {
      return LifecycleOutcome.NOT_FOUND;
    }
    if (current === DbOrderStatus.CANCELLED) {
      this.logger.error({ orderId }, 'payment received for cancelled order');
      return LifecycleOutcome.IGNORED;
    }
    await this.settle(orderId, correlationId);
    return LifecycleOutcome.ALREADY_APPLIED;
  }

  private async resolveNoOp(
    orderId: string,
    target: DbOrderStatus,
    correlationId: string,
  ): Promise<LifecycleOutcome> {
    const current = await this.findStatus(orderId);
    if (current === null) {
      return LifecycleOutcome.NOT_FOUND;
    }
    if (current !== target) {
      return LifecycleOutcome.IGNORED;
    }
    await this.settle(orderId, correlationId);
    return LifecycleOutcome.ALREADY_APPLIED;
  }

  private findOwner(orderId: string): Promise<OrderOwner | null> {
    return this.prisma.order.findUnique({ where: { id: orderId }, select: { userId: true } });
  }

  private async findStatus(orderId: string): Promise<DbOrderStatus | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    return order?.status ?? null;
  }

  private async markSettled(orderId: string): Promise<void> {
    await this.prisma.order.updateMany({
      where: { id: orderId, sideEffectsSettledAt: null },
      data: { sideEffectsSettledAt: new Date() },
    });
  }

  private async clearCartBestEffort(orderId: string, meta: MessageMeta): Promise<void> {
    try {
      await this.cart.clearCart(meta);
    } catch (error) {
      this.logger.warn(
        { err: error, orderId, correlationId: meta.correlationId },
        'Failed to clear cart after payment; it will not be retried',
      );
    }
  }

  private async runRequired(
    action: string,
    orderId: string,
    correlationId: string,
    effect: () => Promise<unknown>,
  ): Promise<void> {
    try {
      await effect();
    } catch (error) {
      this.logger.error(
        { err: error, orderId, correlationId },
        `Order status changed but failed to ${action}`,
      );
      throw error;
    }
  }
}

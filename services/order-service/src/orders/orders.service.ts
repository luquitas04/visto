import { HttpStatus, Injectable } from '@nestjs/common';
import {
  OrderCancelReason,
  OrderStatus,
  Role,
  canAdminTransition,
  type AdminOrderSummary,
  type GetMyOrderPayload,
  type ListAllOrdersPayload,
  type ListMyOrdersPayload,
  type MessageMeta,
  type OrderSummary,
  type OrderView,
  type Paginated,
  type UpdateOrderStatusPayload,
} from '@visto/contracts';
import { createRpcError, requireRole, requireUserId } from '@visto/nest-common';
import { isUUID } from 'class-validator';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LifecycleOutcome, OrderLifecycleService } from './order-lifecycle.service.js';
import {
  ORDER_SUMMARY_SELECT,
  ORDER_VIEW_SELECT,
  STATUS_FROM_DB,
  STATUS_TO_DB,
  toAdminOrderSummary,
  toOrderSummary,
  toOrderView,
} from './order.mapper.js';
import {
  ORDER_ALREADY_PAID_MESSAGE,
  ORDER_NOT_FOUND_MESSAGE,
  buildInvalidTransitionMessage,
} from './orders.constants.js';
import { ALREADY_PAID, PendingOrderCanceller } from './pending-order-canceller.service.js';

const APPLIED_OUTCOMES: readonly LifecycleOutcome[] = [
  LifecycleOutcome.TRANSITIONED,
  LifecycleOutcome.ALREADY_APPLIED,
];

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly canceller: PendingOrderCanceller,
  ) {}

  async listMine(meta: MessageMeta, payload: ListMyOrdersPayload): Promise<Paginated<OrderSummary>> {
    const userId = requireUserId(meta);
    const page = await this.findPage({ userId }, payload);
    return { data: page.rows.map(toOrderSummary), meta: page.meta };
  }

  async getMine(meta: MessageMeta, { id }: GetMyOrderPayload): Promise<OrderView> {
    const userId = requireUserId(meta);
    if (!isUUID(id)) {
      throw createRpcError(HttpStatus.NOT_FOUND, ORDER_NOT_FOUND_MESSAGE);
    }
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      select: ORDER_VIEW_SELECT,
    });
    if (!order) {
      throw createRpcError(HttpStatus.NOT_FOUND, ORDER_NOT_FOUND_MESSAGE);
    }
    return toOrderView(order);
  }

  async listAll(
    meta: MessageMeta,
    payload: ListAllOrdersPayload,
  ): Promise<Paginated<AdminOrderSummary>> {
    requireRole(meta, Role.ADMIN);
    const where: Prisma.OrderWhereInput = {};
    if (payload.status) {
      where.status = STATUS_TO_DB[payload.status];
    }
    if (payload.userId) {
      where.userId = payload.userId;
    }
    const page = await this.findPage(where, payload);
    return { data: page.rows.map(toAdminOrderSummary), meta: page.meta };
  }

  async updateStatus(meta: MessageMeta, { id, status }: UpdateOrderStatusPayload): Promise<OrderView> {
    requireRole(meta, Role.ADMIN);
    const current = isUUID(id) ? await this.findCurrentStatus(id) : null;
    if (current === null) {
      throw createRpcError(HttpStatus.NOT_FOUND, ORDER_NOT_FOUND_MESSAGE);
    }
    if (!canAdminTransition(current, status)) {
      throw this.buildTransitionError(current, status);
    }
    const outcome =
      status === OrderStatus.CANCELLED
        ? await this.cancelByAdmin(id, meta)
        : await this.lifecycle.markShipped(id);
    if (!APPLIED_OUTCOMES.includes(outcome)) {
      throw this.buildTransitionError(current, status);
    }
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: ORDER_VIEW_SELECT,
    });
    if (!order) {
      throw createRpcError(HttpStatus.NOT_FOUND, ORDER_NOT_FOUND_MESSAGE);
    }
    return toOrderView(order);
  }

  private async cancelByAdmin(id: string, meta: MessageMeta) {
    const result = await this.canceller.cancelPending(id, OrderCancelReason.ADMIN, meta);
    if (result === ALREADY_PAID) {
      throw createRpcError(HttpStatus.CONFLICT, ORDER_ALREADY_PAID_MESSAGE);
    }
    return result;
  }

  private buildTransitionError(from: OrderStatus, to: OrderStatus) {
    return createRpcError(HttpStatus.CONFLICT, buildInvalidTransitionMessage(from, to));
  }

  private async findCurrentStatus(id: string): Promise<OrderStatus | null> {
    const order = await this.prisma.order.findUnique({ where: { id }, select: { status: true } });
    return order ? STATUS_FROM_DB[order.status] : null;
  }

  private async findPage(where: Prisma.OrderWhereInput, { page, pageSize }: ListMyOrdersPayload) {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: ORDER_SUMMARY_SELECT,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { rows, meta: { page, pageSize, total } };
  }
}

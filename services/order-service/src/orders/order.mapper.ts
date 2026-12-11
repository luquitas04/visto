import {
  OrderCancelReason,
  OrderStatus,
  type AdminOrderSummary,
  type OrderItemView,
  type OrderSummary,
  type OrderView,
} from '@visto/contracts';
import type { Prisma } from '../generated/prisma/client.js';
import {
  OrderCancelReason as DbOrderCancelReason,
  OrderStatus as DbOrderStatus,
} from '../generated/prisma/enums.js';

export const ORDER_ITEM_SELECT = {
  variantId: true,
  productId: true,
  productSlug: true,
  productName: true,
  colorName: true,
  sku: true,
  imageUrl: true,
  unitPrice: true,
  quantity: true,
  lineTotal: true,
} satisfies Prisma.OrderItemSelect;

export const ORDER_VIEW_SELECT = {
  id: true,
  userId: true,
  status: true,
  total: true,
  itemCount: true,
  cancelReason: true,
  expiresAt: true,
  paidAt: true,
  cancelledAt: true,
  shippedAt: true,
  createdAt: true,
  updatedAt: true,
  items: { select: ORDER_ITEM_SELECT, orderBy: { id: 'asc' } },
} satisfies Prisma.OrderSelect;

export const ORDER_SUMMARY_SELECT = {
  id: true,
  userId: true,
  status: true,
  total: true,
  itemCount: true,
  createdAt: true,
  items: { select: { imageUrl: true }, orderBy: { id: 'asc' }, take: 1 },
} satisfies Prisma.OrderSelect;

export type OrderViewRecord = Prisma.OrderGetPayload<{ select: typeof ORDER_VIEW_SELECT }>;
export type OrderSummaryRecord = Prisma.OrderGetPayload<{ select: typeof ORDER_SUMMARY_SELECT }>;

export const STATUS_FROM_DB: Readonly<Record<DbOrderStatus, OrderStatus>> = {
  PENDING_PAYMENT: OrderStatus.PENDING_PAYMENT,
  PAID: OrderStatus.PAID,
  CANCELLED: OrderStatus.CANCELLED,
  SHIPPED: OrderStatus.SHIPPED,
};

export const STATUS_TO_DB: Readonly<Record<OrderStatus, DbOrderStatus>> = {
  [OrderStatus.PENDING_PAYMENT]: DbOrderStatus.PENDING_PAYMENT,
  [OrderStatus.PAID]: DbOrderStatus.PAID,
  [OrderStatus.CANCELLED]: DbOrderStatus.CANCELLED,
  [OrderStatus.SHIPPED]: DbOrderStatus.SHIPPED,
};

export const CANCEL_REASON_FROM_DB: Readonly<Record<DbOrderCancelReason, OrderCancelReason>> = {
  PAYMENT_FAILED: OrderCancelReason.PAYMENT_FAILED,
  EXPIRED: OrderCancelReason.EXPIRED,
  ADMIN: OrderCancelReason.ADMIN,
  REPLACED: OrderCancelReason.REPLACED,
};

export const CANCEL_REASON_TO_DB: Readonly<Record<OrderCancelReason, DbOrderCancelReason>> = {
  [OrderCancelReason.PAYMENT_FAILED]: DbOrderCancelReason.PAYMENT_FAILED,
  [OrderCancelReason.EXPIRED]: DbOrderCancelReason.EXPIRED,
  [OrderCancelReason.ADMIN]: DbOrderCancelReason.ADMIN,
  [OrderCancelReason.REPLACED]: DbOrderCancelReason.REPLACED,
};

function toIso(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

export function toOrderSummary(order: OrderSummaryRecord): OrderSummary {
  return {
    id: order.id,
    status: STATUS_FROM_DB[order.status],
    total: order.total,
    itemCount: order.itemCount,
    thumbnailUrl: order.items[0]?.imageUrl ?? null,
    createdAt: order.createdAt.toISOString(),
  };
}

export function toAdminOrderSummary(order: OrderSummaryRecord): AdminOrderSummary {
  return { ...toOrderSummary(order), userId: order.userId };
}

export function toOrderView(order: OrderViewRecord): OrderView {
  const items: OrderItemView[] = order.items.map((item) => ({ ...item }));
  return {
    id: order.id,
    userId: order.userId,
    status: STATUS_FROM_DB[order.status],
    total: order.total,
    itemCount: order.itemCount,
    thumbnailUrl: items[0]?.imageUrl ?? null,
    createdAt: order.createdAt.toISOString(),
    items,
    cancelReason: order.cancelReason ? CANCEL_REASON_FROM_DB[order.cancelReason] : null,
    expiresAt: order.expiresAt.toISOString(),
    paidAt: toIso(order.paidAt),
    cancelledAt: toIso(order.cancelledAt),
    shippedAt: toIso(order.shippedAt),
    updatedAt: order.updatedAt.toISOString(),
  };
}

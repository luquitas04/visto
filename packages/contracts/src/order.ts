import type { StockItem } from './catalog';
import type { PaginationQuery } from './pagination';

export enum OrderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
  SHIPPED = 'SHIPPED',
}

export enum OrderCancelReason {
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  EXPIRED = 'EXPIRED',
  ADMIN = 'ADMIN',
  REPLACED = 'REPLACED',
}

export const ORDER_RULES = {
  PAYMENT_WINDOW_MINUTES: 30,
  EXPIRATION_BATCH_SIZE: 50,
} as const;

export const ADMIN_ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  [OrderStatus.PENDING_PAYMENT]: [OrderStatus.CANCELLED],
  [OrderStatus.PAID]: [OrderStatus.SHIPPED],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.SHIPPED]: [],
};

export function canAdminTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ADMIN_ORDER_TRANSITIONS[from].includes(to);
}

export interface CreateOrderResult {
  orderId: string;
  checkoutUrl: string;
  expiresAt: string;
}

export interface OrderItemView {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  colorName: string;
  sku: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderSummary {
  id: string;
  status: OrderStatus;
  total: number;
  itemCount: number;
  thumbnailUrl: string | null;
  createdAt: string;
}

export interface AdminOrderSummary extends OrderSummary {
  userId: string;
}

export interface OrderView extends AdminOrderSummary {
  items: OrderItemView[];
  cancelReason: OrderCancelReason | null;
  expiresAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  shippedAt: string | null;
  updatedAt: string;
}

export type ListMyOrdersPayload = PaginationQuery;

export interface GetMyOrderPayload {
  id: string;
}

export interface ListAllOrdersPayload extends PaginationQuery {
  status?: OrderStatus;
  userId?: string;
}

export type AdminTargetStatus = OrderStatus.SHIPPED | OrderStatus.CANCELLED;

export interface UpdateOrderStatusPayload {
  id: string;
  status: AdminTargetStatus;
}

export interface OrderCreatedData {
  orderId: string;
  userId: string;
  total: number;
  items: StockItem[];
}

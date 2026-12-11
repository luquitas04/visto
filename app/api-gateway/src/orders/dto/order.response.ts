import { ApiProperty } from '@nestjs/swagger';
import {
  type AdminOrderSummary,
  type CreateOrderResult,
  type OrderItemView,
  OrderCancelReason,
  OrderStatus,
  type OrderSummary,
  type OrderView,
  type Paginated,
} from '@visto/contracts';
import { PaginationMetaResponse } from '../../catalog/dto/paginated.response.js';

export class CreateOrderResultResponse implements CreateOrderResult {
  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ example: 'https://checkout.stripe.com/c/pay/cs_test_123' })
  checkoutUrl!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class OrderItemViewResponse implements OrderItemView {
  @ApiProperty({ format: 'uuid' })
  variantId!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty({ example: 'aviador-clasico' })
  productSlug!: string;

  @ApiProperty({ example: 'Aviador Clásico' })
  productName!: string;

  @ApiProperty({ example: 'Negro' })
  colorName!: string;

  @ApiProperty({ example: 'AVC-NEG' })
  sku!: string;

  @ApiProperty({ type: String, nullable: true })
  imageUrl!: string | null;

  @ApiProperty({ type: Number, example: 125000 })
  unitPrice!: number;

  @ApiProperty({ type: Number, example: 2 })
  quantity!: number;

  @ApiProperty({ type: Number, example: 250000 })
  lineTotal!: number;
}

export class OrderSummaryResponse implements OrderSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: OrderStatus })
  status!: OrderStatus;

  @ApiProperty({ type: Number, example: 250000 })
  total!: number;

  @ApiProperty({ type: Number, example: 2 })
  itemCount!: number;

  @ApiProperty({ type: String, nullable: true })
  thumbnailUrl!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class AdminOrderSummaryResponse extends OrderSummaryResponse implements AdminOrderSummary {
  @ApiProperty({ format: 'uuid' })
  userId!: string;
}

export class OrderViewResponse extends AdminOrderSummaryResponse implements OrderView {
  @ApiProperty({ type: () => [OrderItemViewResponse] })
  items!: OrderItemViewResponse[];

  @ApiProperty({ enum: OrderCancelReason, nullable: true })
  cancelReason!: OrderCancelReason | null;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  paidAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  shippedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class PaginatedOrderSummaryResponse implements Paginated<OrderSummaryResponse> {
  @ApiProperty({ type: () => [OrderSummaryResponse] })
  data!: OrderSummaryResponse[];

  @ApiProperty({ type: () => PaginationMetaResponse })
  meta!: PaginationMetaResponse;
}

export class PaginatedAdminOrderSummaryResponse implements Paginated<AdminOrderSummaryResponse> {
  @ApiProperty({ type: () => [AdminOrderSummaryResponse] })
  data!: AdminOrderSummaryResponse[];

  @ApiProperty({ type: () => PaginationMetaResponse })
  meta!: PaginationMetaResponse;
}

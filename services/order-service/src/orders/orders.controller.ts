import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ORDER_PATTERNS,
  type AdminOrderSummary,
  type CreateOrderResult,
  type GetMyOrderPayload,
  type ListAllOrdersPayload,
  type ListMyOrdersPayload,
  type OrderSummary,
  type OrderView,
  type Paginated,
  type RpcMessage,
  type UpdateOrderStatusPayload,
} from '@visto/contracts';
import { OrderCreationService } from './order-creation.service.js';
import { OrdersService } from './orders.service.js';

@Controller()
export class OrdersController {
  constructor(
    private readonly orderCreationService: OrderCreationService,
    private readonly ordersService: OrdersService,
  ) {}

  @MessagePattern(ORDER_PATTERNS.CREATE)
  create(@Payload() message: RpcMessage<unknown>): Promise<CreateOrderResult> {
    return this.orderCreationService.create(message.meta);
  }

  @MessagePattern(ORDER_PATTERNS.LIST_MINE)
  listMine(@Payload() message: RpcMessage<ListMyOrdersPayload>): Promise<Paginated<OrderSummary>> {
    return this.ordersService.listMine(message.meta, message.data);
  }

  @MessagePattern(ORDER_PATTERNS.GET_MINE)
  getMine(@Payload() message: RpcMessage<GetMyOrderPayload>): Promise<OrderView> {
    return this.ordersService.getMine(message.meta, message.data);
  }

  @MessagePattern(ORDER_PATTERNS.LIST_ALL)
  listAll(
    @Payload() message: RpcMessage<ListAllOrdersPayload>,
  ): Promise<Paginated<AdminOrderSummary>> {
    return this.ordersService.listAll(message.meta, message.data);
  }

  @MessagePattern(ORDER_PATTERNS.UPDATE_STATUS)
  updateStatus(@Payload() message: RpcMessage<UpdateOrderStatusPayload>): Promise<OrderView> {
    return this.ordersService.updateStatus(message.meta, message.data);
  }
}

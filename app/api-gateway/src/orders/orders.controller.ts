import { Controller, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type CreateOrderResult,
  type GetMyOrderPayload,
  type ListMyOrdersPayload,
  type MessageMeta,
  ORDER_PATTERNS,
  ORDER_RULES,
  type OrderSummary,
  type OrderView,
  type Paginated,
  QUEUES,
  Role,
} from '@visto/contracts';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ParseUuidPipe } from '../common/parse-uuid.pipe.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto.js';
import {
  CreateOrderResultResponse,
  OrderViewResponse,
  PaginatedOrderSummaryResponse,
} from './dto/order.response.js';
import { ORDER_NOT_FOUND_MESSAGE } from './orders.constants.js';

@ApiTags('orders')
@ApiBearerAuth()
@Roles(Role.CUSTOMER)
@Controller('orders')
export class OrdersController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Post()
  @ApiOperation({
    summary: 'Crear un pedido desde el carrito',
    description: `Crea el pedido con el contenido del carrito, reserva el stock y devuelve la URL de Stripe Checkout. El cliente tiene ${ORDER_RULES.PAYMENT_WINDOW_MINUTES} minutos para pagar; pasado ese plazo el pedido se cancela y el stock se libera. Responde 409 si el carrito está vacío, tiene ítems no disponibles o no hay stock suficiente.`,
  })
  @ApiCreatedResponse({ type: CreateOrderResultResponse })
  @ApiErrorResponses(
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    {
      status: HttpStatus.CONFLICT,
      description: 'Carrito vacío, ítems no disponibles o stock insuficiente.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  create(@RequestMeta() meta: MessageMeta): Promise<CreateOrderResult> {
    return this.rpcClient.send<CreateOrderResult, Record<string, never>>(
      QUEUES.ORDER,
      ORDER_PATTERNS.CREATE,
      {},
      meta,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Listar mis pedidos' })
  @ApiOkResponse({ type: PaginatedOrderSummaryResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  list(
    @Query() query: ListOrdersQueryDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<Paginated<OrderSummary>> {
    return this.rpcClient.send<Paginated<OrderSummary>, ListMyOrdersPayload>(
      QUEUES.ORDER,
      ORDER_PATTERNS.LIST_MINE,
      { page: query.page, pageSize: query.pageSize },
      meta,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener un pedido propio',
    description: 'Responde 404 si el pedido no existe o pertenece a otro cliente.',
  })
  @ApiOkResponse({ type: OrderViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    {
      status: HttpStatus.NOT_FOUND,
      description: 'El pedido no existe o pertenece a otro cliente.',
      message: ORDER_NOT_FOUND_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  get(
    @Param('id', ParseUuidPipe) id: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<OrderView> {
    return this.rpcClient.send<OrderView, GetMyOrderPayload>(
      QUEUES.ORDER,
      ORDER_PATTERNS.GET_MINE,
      { id },
      meta,
    );
  }
}

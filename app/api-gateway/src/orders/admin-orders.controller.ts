import { Body, Controller, Get, HttpStatus, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AdminOrderSummary,
  type ListAllOrdersPayload,
  type MessageMeta,
  ORDER_PATTERNS,
  type OrderView,
  type Paginated,
  QUEUES,
  Role,
  type UpdateOrderStatusPayload,
} from '@visto/contracts';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ParseUuidPipe } from '../common/parse-uuid.pipe.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { AdminListOrdersQueryDto } from './dto/admin-list-orders-query.dto.js';
import { OrderViewResponse, PaginatedAdminOrderSummaryResponse } from './dto/order.response.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { ORDER_NOT_FOUND_MESSAGE } from './orders.constants.js';

@ApiTags('admin-orders')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get()
  @ApiOperation({
    summary: 'Listar todos los pedidos',
    description: 'Permite filtrar por estado y por usuario.',
  })
  @ApiOkResponse({ type: PaginatedAdminOrderSummaryResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  list(
    @Query() query: AdminListOrdersQueryDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<Paginated<AdminOrderSummary>> {
    return this.rpcClient.send<Paginated<AdminOrderSummary>, ListAllOrdersPayload>(
      QUEUES.ORDER,
      ORDER_PATTERNS.LIST_ALL,
      {
        page: query.page,
        pageSize: query.pageSize,
        ...(query.status !== undefined && { status: query.status }),
        ...(query.userId !== undefined && { userId: query.userId }),
      },
      meta,
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Cambiar el estado de un pedido',
    description:
      'Solo se permiten las transiciones PAID a SHIPPED y PENDING_PAYMENT a CANCELLED. Cualquier otra responde 409.',
  })
  @ApiBody({ type: UpdateOrderStatusDto })
  @ApiOkResponse({ type: OrderViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    {
      status: HttpStatus.NOT_FOUND,
      description: 'Pedido no encontrado.',
      message: ORDER_NOT_FOUND_MESSAGE,
    },
    {
      status: HttpStatus.CONFLICT,
      description: 'La transición de estado no está permitida.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  updateStatus(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<OrderView> {
    return this.rpcClient.send<OrderView, UpdateOrderStatusPayload>(
      QUEUES.ORDER,
      ORDER_PATTERNS.UPDATE_STATUS,
      { id, status: dto.status },
      meta,
    );
  }
}

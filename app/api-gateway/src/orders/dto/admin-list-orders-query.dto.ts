import { ApiPropertyOptional } from '@nestjs/swagger';
import { type ListAllOrdersPayload, OrderStatus } from '@visto/contracts';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ListOrdersQueryDto } from './list-orders-query.dto.js';

export class AdminListOrdersQueryDto extends ListOrdersQueryDto implements ListAllOrdersPayload {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus, { message: 'El estado del pedido no es válido.' })
  status?: OrderStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID(undefined, { message: 'El identificador del usuario no es válido.' })
  userId?: string;
}

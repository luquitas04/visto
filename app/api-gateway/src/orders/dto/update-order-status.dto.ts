import { ApiProperty } from '@nestjs/swagger';
import { type AdminTargetStatus, OrderStatus } from '@visto/contracts';
import { IsIn } from 'class-validator';

export const ADMIN_TARGET_STATUSES: readonly AdminTargetStatus[] = [
  OrderStatus.SHIPPED,
  OrderStatus.CANCELLED,
];

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: ADMIN_TARGET_STATUSES, example: OrderStatus.SHIPPED })
  @IsIn(ADMIN_TARGET_STATUSES, { message: 'El estado debe ser SHIPPED o CANCELLED.' })
  status!: AdminTargetStatus;
}

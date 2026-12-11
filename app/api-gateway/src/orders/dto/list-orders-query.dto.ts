import { ApiPropertyOptional } from '@nestjs/swagger';
import { type ListMyOrdersPayload, PAGINATION } from '@visto/contracts';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class ListOrdersQueryDto implements ListMyOrdersPayload {
  @ApiPropertyOptional({ type: Number, minimum: 1, default: PAGINATION.DEFAULT_PAGE })
  @Type(() => Number)
  @IsInt({ message: 'La página debe ser un número entero.' })
  @Min(1, { message: 'La página debe ser mayor o igual a 1.' })
  page: number = PAGINATION.DEFAULT_PAGE;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: PAGINATION.MAX_PAGE_SIZE,
    default: PAGINATION.DEFAULT_PAGE_SIZE,
  })
  @Type(() => Number)
  @IsInt({ message: 'El tamaño de página debe ser un número entero.' })
  @Min(1, { message: 'El tamaño de página debe ser mayor o igual a 1.' })
  @Max(PAGINATION.MAX_PAGE_SIZE, {
    message: `El tamaño de página no puede superar ${PAGINATION.MAX_PAGE_SIZE}.`,
  })
  pageSize: number = PAGINATION.DEFAULT_PAGE_SIZE;
}

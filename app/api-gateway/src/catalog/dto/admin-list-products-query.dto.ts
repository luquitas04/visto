import { ApiPropertyOptional } from '@nestjs/swagger';
import { type AdminListProductsPayload, StockStatus } from '@visto/contracts';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { BooleanQuery } from '../../common/boolean-query.transform.js';
import { ListProductsQueryDto } from './list-products-query.dto.js';

export class AdminListProductsQueryDto
  extends ListProductsQueryDto
  implements AdminListProductsPayload
{
  @ApiPropertyOptional({ type: Boolean, description: 'Si se omite se listan todos.' })
  @IsOptional()
  @BooleanQuery()
  @IsBoolean({ message: 'El estado activo debe ser true o false.' })
  isActive?: boolean;

  @ApiPropertyOptional({ enum: StockStatus })
  @IsOptional()
  @IsEnum(StockStatus, { message: 'El estado de stock no es válido.' })
  stockStatus?: StockStatus;
}

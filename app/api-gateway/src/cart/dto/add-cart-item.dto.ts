import { ApiProperty } from '@nestjs/swagger';
import type { AddCartItemPayload } from '@visto/contracts';
import { IsUUID } from 'class-validator';
import { QuantityField } from './cart-quantity.decorator.js';

export class AddCartItemDto implements AddCartItemPayload {
  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'El identificador de la variante no es válido.' })
  variantId!: string;

  @QuantityField()
  quantity!: number;
}

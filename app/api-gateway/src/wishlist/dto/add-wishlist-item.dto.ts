import { ApiProperty } from '@nestjs/swagger';
import type { AddWishlistItemPayload } from '@visto/contracts';
import { IsUUID } from 'class-validator';

export class AddWishlistItemDto implements AddWishlistItemPayload {
  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'El identificador del producto no es válido.' })
  productId!: string;
}

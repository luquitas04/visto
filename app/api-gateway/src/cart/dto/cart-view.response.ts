import { ApiProperty } from '@nestjs/swagger';
import type { CartItemView, CartView } from '@visto/contracts';

export class CartItemViewResponse implements CartItemView {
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

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/images/products/aviador-clasico/negro-1.jpg',
  })
  imageUrl!: string | null;

  @ApiProperty({ type: Number, example: 2 })
  quantity!: number;

  @ApiProperty({ type: Number, example: 129900, description: 'Pesos enteros.' })
  unitPrice!: number;

  @ApiProperty({ type: Number, example: 259800, description: 'Pesos enteros.' })
  lineTotal!: number;

  @ApiProperty({ type: Number, example: 10, description: 'Unidades disponibles en stock.' })
  availableStock!: number;

  @ApiProperty({
    description: 'Falso si la variante ya no está disponible o no alcanza el stock.',
  })
  isPurchasable!: boolean;
}

export class CartViewResponse implements CartView {
  @ApiProperty({ type: () => [CartItemViewResponse] })
  items!: CartItemViewResponse[];

  @ApiProperty({ type: Number, example: 3, description: 'Cantidad total de unidades.' })
  itemCount!: number;

  @ApiProperty({
    type: Number,
    example: 259800,
    description: 'Pesos enteros. Excluye las líneas no disponibles.',
  })
  subtotal!: number;

  @ApiProperty({ description: 'Verdadero si alguna línea no se puede comprar.' })
  hasUnavailableItems!: boolean;
}

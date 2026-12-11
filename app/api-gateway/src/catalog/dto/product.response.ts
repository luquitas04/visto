import { ApiProperty } from '@nestjs/swagger';
import {
  type CollectionDetail,
  type ColorOption,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type ProductDetail,
  type ProductSummary,
  type PublicVariant,
} from '@visto/contracts';

export class ColorOptionResponse implements ColorOption {
  @ApiProperty({ example: 'Negro' })
  colorName!: string;

  @ApiProperty({ example: '#1A1A1A' })
  colorHex!: string;
}

export class ProductSummaryResponse implements ProductSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'aviador-clasico' })
  slug!: string;

  @ApiProperty({ example: 'Aviador Clásico' })
  name!: string;

  @ApiProperty({ enum: FrameShape })
  shape!: FrameShape;

  @ApiProperty({ enum: FrameMaterial })
  material!: FrameMaterial;

  @ApiProperty({ enum: FrameSize })
  frameSize!: FrameSize;

  @ApiProperty({ type: Number, example: 129900, description: 'Pesos enteros.' })
  basePrice!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/images/products/aviador-clasico/negro-1.jpg',
  })
  thumbnailUrl!: string | null;

  @ApiProperty({ type: () => [ColorOptionResponse] })
  colors!: ColorOptionResponse[];

  @ApiProperty({ description: 'Falso si no hay stock.' })
  isPurchasable!: boolean;
}

export class PublicVariantResponse extends ColorOptionResponse implements PublicVariant {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'AVC-NEG' })
  sku!: string;

  @ApiProperty({ type: [String] })
  images!: string[];

  @ApiProperty({ description: 'Falso si no hay stock.' })
  isPurchasable!: boolean;
}

export class ProductDetailResponse extends ProductSummaryResponse implements ProductDetail {
  @ApiProperty()
  description!: string;

  @ApiProperty({ type: String, nullable: true })
  model3dUrl!: string | null;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  lensWidth!: number;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  bridgeWidth!: number;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  templeLength!: number;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  frameWidth!: number;

  @ApiProperty({ type: () => [PublicVariantResponse] })
  variants!: PublicVariantResponse[];
}

export class CollectionDetailResponse implements CollectionDetail {
  @ApiProperty({ example: 'destacados' })
  slug!: string;

  @ApiProperty({ example: 'Destacados' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: () => [ProductSummaryResponse] })
  products!: ProductSummaryResponse[];
}

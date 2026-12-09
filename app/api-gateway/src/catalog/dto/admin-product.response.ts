import { ApiProperty } from '@nestjs/swagger';
import {
  type AdminProduct,
  type AdminVariant,
  FrameMaterial,
  FrameShape,
  FrameSize,
  StockStatus,
} from '@visto/contracts';
import { PublicVariantResponse } from './product.response.js';

export class AdminVariantResponse extends PublicVariantResponse implements AdminVariant {
  @ApiProperty({ type: Number })
  stock!: number;

  @ApiProperty({ enum: StockStatus })
  stockStatus!: StockStatus;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class AdminProductResponse implements AdminProduct {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'aviador-clasico' })
  slug!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ enum: FrameShape })
  shape!: FrameShape;

  @ApiProperty({ enum: FrameMaterial })
  material!: FrameMaterial;

  @ApiProperty({ enum: FrameSize })
  frameSize!: FrameSize;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  lensWidth!: number;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  bridgeWidth!: number;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  templeLength!: number;

  @ApiProperty({ type: Number, description: 'Milímetros.' })
  frameWidth!: number;

  @ApiProperty({ type: Number, description: 'Pesos enteros.' })
  basePrice!: number;

  @ApiProperty({ type: String, nullable: true })
  model3dUrl!: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  isPurchasable!: boolean;

  @ApiProperty({ enum: StockStatus })
  stockStatus!: StockStatus;

  @ApiProperty({ type: Number, description: 'Suma del stock de las variantes activas.' })
  totalStock!: number;

  @ApiProperty({ type: () => [AdminVariantResponse] })
  variants!: AdminVariantResponse[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

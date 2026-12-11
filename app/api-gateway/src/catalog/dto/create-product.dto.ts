import { ApiProperty } from '@nestjs/swagger';
import {
  CATALOG_RULES,
  type CreateProductPayload,
  FrameMaterial,
  FrameShape,
  FrameSize,
} from '@visto/contracts';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, ValidateNested } from 'class-validator';
import {
  BasePriceField,
  DescriptionField,
  EnumField,
  IsActiveField,
  MeasurementField,
  Model3dUrlField,
  NameField,
  SlugField,
} from './catalog-fields.decorators.js';
import { HasUniqueSkus } from './catalog-validators.js';
import { VariantDto } from './variant.dto.js';

export class CreateProductDto implements CreateProductPayload {
  @SlugField()
  slug?: string;

  @NameField(false)
  name!: string;

  @DescriptionField(false)
  description!: string;

  @EnumField(FrameShape, 'La forma no es válida.', false)
  shape!: FrameShape;

  @EnumField(FrameMaterial, 'El material no es válido.', false)
  material!: FrameMaterial;

  @EnumField(FrameSize, 'El talle no es válido.', false)
  frameSize!: FrameSize;

  @MeasurementField('El ancho del cristal', CATALOG_RULES.LENS_WIDTH_MM, 52, false)
  lensWidth!: number;

  @MeasurementField('El ancho del puente', CATALOG_RULES.BRIDGE_WIDTH_MM, 18, false)
  bridgeWidth!: number;

  @MeasurementField('El largo de la patilla', CATALOG_RULES.TEMPLE_LENGTH_MM, 140, false)
  templeLength!: number;

  @MeasurementField('El ancho del armazón', CATALOG_RULES.FRAME_WIDTH_MM, 135, false)
  frameWidth!: number;

  @BasePriceField(false)
  basePrice!: number;

  @Model3dUrlField()
  model3dUrl?: string | null;

  @IsActiveField()
  isActive?: boolean;

  @ApiProperty({
    type: () => [VariantDto],
    minItems: 1,
    maxItems: CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT,
  })
  @IsArray({ message: 'Las variantes deben ser una lista.' })
  @ArrayMinSize(1, { message: 'El producto necesita al menos una variante.' })
  @ArrayMaxSize(CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT, {
    message: `El producto admite hasta ${CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT} variantes.`,
  })
  @HasUniqueSkus()
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  variants!: VariantDto[];
}

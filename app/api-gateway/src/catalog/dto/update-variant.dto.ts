import type { UpdateVariantData } from '@visto/contracts';
import {
  ColorHexField,
  ColorNameField,
  ImagesField,
  IsActiveField,
  SkuField,
  StockField,
} from './catalog-fields.decorators.js';

export class UpdateVariantDto implements UpdateVariantData {
  @ColorNameField(true)
  colorName?: string;

  @ColorHexField(true)
  colorHex?: string;

  @SkuField(true)
  sku?: string;

  @StockField(true)
  stock?: number;

  @ImagesField(true)
  images?: string[];

  @IsActiveField()
  isActive?: boolean;
}

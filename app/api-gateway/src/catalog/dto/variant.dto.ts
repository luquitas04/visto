import type { VariantInput } from '@visto/contracts';
import {
  ColorHexField,
  ColorNameField,
  ImagesField,
  SkuField,
  StockField,
} from './catalog-fields.decorators.js';

export class VariantDto implements VariantInput {
  @ColorNameField(false)
  colorName!: string;

  @ColorHexField(false)
  colorHex!: string;

  @SkuField(false)
  sku!: string;

  @StockField(false)
  stock!: number;

  @ImagesField(false)
  images!: string[];
}

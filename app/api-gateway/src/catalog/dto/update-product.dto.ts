import {
  CATALOG_RULES,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type UpdateProductData,
} from '@visto/contracts';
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

export class UpdateProductDto implements UpdateProductData {
  @SlugField()
  slug?: string;

  @NameField(true)
  name?: string;

  @DescriptionField(true)
  description?: string;

  @EnumField(FrameShape, 'La forma no es válida.', true)
  shape?: FrameShape;

  @EnumField(FrameMaterial, 'El material no es válido.', true)
  material?: FrameMaterial;

  @EnumField(FrameSize, 'El talle no es válido.', true)
  frameSize?: FrameSize;

  @MeasurementField('El ancho del cristal', CATALOG_RULES.LENS_WIDTH_MM, 52, true)
  lensWidth?: number;

  @MeasurementField('El ancho del puente', CATALOG_RULES.BRIDGE_WIDTH_MM, 18, true)
  bridgeWidth?: number;

  @MeasurementField('El largo de la patilla', CATALOG_RULES.TEMPLE_LENGTH_MM, 140, true)
  templeLength?: number;

  @MeasurementField('El ancho del armazón', CATALOG_RULES.FRAME_WIDTH_MM, 135, true)
  frameWidth?: number;

  @BasePriceField(true)
  basePrice?: number;

  @Model3dUrlField()
  model3dUrl?: string | null;

  @IsActiveField()
  isActive?: boolean;
}

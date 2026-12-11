import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  CATALOG_RULES,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type ListProductsPayload,
  PAGINATION,
  ProductSort,
} from '@visto/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CommaSeparated } from '../../common/comma-separated.transform.js';
import { TrimToUndefined } from '../../common/trim-to-undefined.transform.js';
import { IsNotGreaterThanMaxPrice } from './catalog-validators.js';

const MAX_FILTER_VALUES_MESSAGE = `Podés filtrar por hasta ${CATALOG_RULES.MAX_FILTER_VALUES} valores.`;

export class ListProductsQueryDto implements ListProductsPayload {
  @ApiPropertyOptional({ type: Number, minimum: 1, default: PAGINATION.DEFAULT_PAGE })
  @Type(() => Number)
  @IsInt({ message: 'La página debe ser un número entero.' })
  @Min(1, { message: 'La página debe ser mayor o igual a 1.' })
  page: number = PAGINATION.DEFAULT_PAGE;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: PAGINATION.MAX_PAGE_SIZE,
    default: PAGINATION.DEFAULT_PAGE_SIZE,
  })
  @Type(() => Number)
  @IsInt({ message: 'El tamaño de página debe ser un número entero.' })
  @Min(1, { message: 'El tamaño de página debe ser mayor o igual a 1.' })
  @Max(PAGINATION.MAX_PAGE_SIZE, {
    message: `El tamaño de página no puede superar ${PAGINATION.MAX_PAGE_SIZE}.`,
  })
  pageSize: number = PAGINATION.DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({ enum: ProductSort, default: ProductSort.NEWEST })
  @IsEnum(ProductSort, { message: 'El orden no es válido.' })
  sort: ProductSort = ProductSort.NEWEST;

  @ApiPropertyOptional({
    type: String,
    description: `Valores separados por coma: ${Object.values(FrameShape).join(', ')}.`,
    example: 'AVIATOR,ROUND',
  })
  @IsOptional()
  @CommaSeparated()
  @IsEnum(FrameShape, { each: true, message: 'La forma no es válida.' })
  @ArrayMaxSize(CATALOG_RULES.MAX_FILTER_VALUES, { message: MAX_FILTER_VALUES_MESSAGE })
  shape?: FrameShape[];

  @ApiPropertyOptional({
    type: String,
    description: `Valores separados por coma: ${Object.values(FrameMaterial).join(', ')}.`,
    example: 'ACETATE,METAL',
  })
  @IsOptional()
  @CommaSeparated()
  @IsEnum(FrameMaterial, { each: true, message: 'El material no es válido.' })
  @ArrayMaxSize(CATALOG_RULES.MAX_FILTER_VALUES, { message: MAX_FILTER_VALUES_MESSAGE })
  material?: FrameMaterial[];

  @ApiPropertyOptional({
    type: String,
    description: `Valores separados por coma: ${Object.values(FrameSize).join(', ')}.`,
    example: 'M,L',
  })
  @IsOptional()
  @CommaSeparated()
  @IsEnum(FrameSize, { each: true, message: 'El talle no es válido.' })
  @ArrayMaxSize(CATALOG_RULES.MAX_FILTER_VALUES, { message: MAX_FILTER_VALUES_MESSAGE })
  frameSize?: FrameSize[];

  @ApiPropertyOptional({
    type: String,
    description: 'Nombres de color separados por coma, sin distinguir mayúsculas.',
    example: 'negro,carey',
  })
  @IsOptional()
  @CommaSeparated()
  @IsString({ each: true, message: 'El color debe ser un texto.' })
  @Length(1, CATALOG_RULES.COLOR_NAME_MAX_LENGTH, {
    each: true,
    message: `Cada color debe tener entre 1 y ${CATALOG_RULES.COLOR_NAME_MAX_LENGTH} caracteres.`,
  })
  @ArrayMaxSize(CATALOG_RULES.MAX_FILTER_VALUES, { message: MAX_FILTER_VALUES_MESSAGE })
  color?: string[];

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: CATALOG_RULES.MAX_PRICE,
    description: 'Pesos enteros, inclusivo.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El precio mínimo debe ser un número entero.' })
  @Min(0, { message: 'El precio mínimo no puede ser negativo.' })
  @Max(CATALOG_RULES.MAX_PRICE, {
    message: `El precio mínimo no puede superar ${CATALOG_RULES.MAX_PRICE}.`,
  })
  @IsNotGreaterThanMaxPrice()
  minPrice?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: CATALOG_RULES.MAX_PRICE,
    description: 'Pesos enteros, inclusivo.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El precio máximo debe ser un número entero.' })
  @Min(0, { message: 'El precio máximo no puede ser negativo.' })
  @Max(CATALOG_RULES.MAX_PRICE, {
    message: `El precio máximo no puede superar ${CATALOG_RULES.MAX_PRICE}.`,
  })
  maxPrice?: number;

  @ApiPropertyOptional({
    type: String,
    maxLength: CATALOG_RULES.SEARCH_MAX_LENGTH,
    description: 'Texto contenido en el nombre o la descripción.',
  })
  @IsOptional()
  @TrimToUndefined()
  @IsString({ message: 'La búsqueda debe ser un texto.' })
  @MaxLength(CATALOG_RULES.SEARCH_MAX_LENGTH, {
    message: `La búsqueda no puede superar los ${CATALOG_RULES.SEARCH_MAX_LENGTH} caracteres.`,
  })
  search?: string;
}

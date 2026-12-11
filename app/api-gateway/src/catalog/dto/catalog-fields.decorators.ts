import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { CATALOG_RULES } from '@visto/contracts';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Trim } from '../../common/trim.transform.js';
import { IsAssetUrl } from './catalog-validators.js';

interface Range {
  MIN: number;
  MAX: number;
}

const isDefined = (_object: unknown, value: unknown): boolean => value !== undefined;

function whenProvided(isOptional: boolean): PropertyDecorator[] {
  return isOptional ? [ValidateIf(isDefined)] : [];
}

export function SlugField(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: false,
      example: 'aviador-clasico',
      maxLength: CATALOG_RULES.SLUG_MAX_LENGTH,
      description: 'Si se omite se genera a partir del nombre.',
    }),
    ...whenProvided(true),
    IsString({ message: 'El slug debe ser un texto.' }),
    MaxLength(CATALOG_RULES.SLUG_MAX_LENGTH, {
      message: `El slug no puede superar los ${CATALOG_RULES.SLUG_MAX_LENGTH} caracteres.`,
    }),
    Matches(CATALOG_RULES.SLUG_PATTERN, {
      message: 'El slug solo puede tener minúsculas, números y guiones.',
    }),
  );
}

export function NameField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      example: 'Aviador Clásico',
      maxLength: CATALOG_RULES.NAME_MAX_LENGTH,
    }),
    ...whenProvided(isOptional),
    Trim(),
    IsString({ message: 'El nombre debe ser un texto.' }),
    IsNotEmpty({ message: 'El nombre no puede estar vacío.' }),
    MaxLength(CATALOG_RULES.NAME_MAX_LENGTH, {
      message: `El nombre no puede superar los ${CATALOG_RULES.NAME_MAX_LENGTH} caracteres.`,
    }),
  );
}

export function DescriptionField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      example: 'Armazón liviano de estilo aviador.',
      maxLength: CATALOG_RULES.DESCRIPTION_MAX_LENGTH,
    }),
    ...whenProvided(isOptional),
    Trim(),
    IsString({ message: 'La descripción debe ser un texto.' }),
    IsNotEmpty({ message: 'La descripción no puede estar vacía.' }),
    MaxLength(CATALOG_RULES.DESCRIPTION_MAX_LENGTH, {
      message: `La descripción no puede superar los ${CATALOG_RULES.DESCRIPTION_MAX_LENGTH} caracteres.`,
    }),
  );
}

export function EnumField(
  enumType: Record<string, string>,
  message: string,
  isOptional: boolean,
): PropertyDecorator {
  return applyDecorators(
    ApiProperty({ enum: enumType, required: !isOptional }),
    ...whenProvided(isOptional),
    IsEnum(enumType, { message }),
  );
}

export function MeasurementField(
  label: string,
  range: Range,
  example: number,
  isOptional: boolean,
): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      type: Number,
      example,
      minimum: range.MIN,
      maximum: range.MAX,
      description: 'Milímetros.',
    }),
    ...whenProvided(isOptional),
    IsInt({ message: `${label} debe ser un número entero.` }),
    Min(range.MIN, { message: `${label} debe estar entre ${range.MIN} y ${range.MAX} mm.` }),
    Max(range.MAX, { message: `${label} debe estar entre ${range.MIN} y ${range.MAX} mm.` }),
  );
}

export function BasePriceField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      type: Number,
      example: 129900,
      minimum: 1,
      maximum: CATALOG_RULES.MAX_PRICE,
      description: 'Pesos enteros.',
    }),
    ...whenProvided(isOptional),
    IsInt({ message: 'El precio debe ser un número entero.' }),
    Min(1, { message: `El precio debe estar entre 1 y ${CATALOG_RULES.MAX_PRICE}.` }),
    Max(CATALOG_RULES.MAX_PRICE, {
      message: `El precio debe estar entre 1 y ${CATALOG_RULES.MAX_PRICE}.`,
    }),
  );
}

export function Model3dUrlField(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: false,
      nullable: true,
      type: String,
      example: '/models/aviador-clasico.glb',
      description: 'Ruta relativa o URL https. Enviá null para quitarlo.',
    }),
    IsOptional(),
    IsAssetUrl({ message: 'La URL del modelo 3D no es válida.' }),
  );
}

export function IsActiveField(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({ required: false, type: Boolean, example: true }),
    ...whenProvided(true),
    IsBoolean({ message: 'El estado activo debe ser verdadero o falso.' }),
  );
}

export function ColorNameField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      example: 'Negro',
      minLength: 1,
      maxLength: CATALOG_RULES.COLOR_NAME_MAX_LENGTH,
    }),
    ...whenProvided(isOptional),
    Trim(),
    IsString({ message: 'El nombre del color debe ser un texto.' }),
    IsNotEmpty({ message: 'El nombre del color no puede estar vacío.' }),
    MaxLength(CATALOG_RULES.COLOR_NAME_MAX_LENGTH, {
      message: `El nombre del color no puede superar los ${CATALOG_RULES.COLOR_NAME_MAX_LENGTH} caracteres.`,
    }),
  );
}

export function ColorHexField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({ required: !isOptional, example: '#1A1A1A', pattern: '^#[0-9A-Fa-f]{6}$' }),
    ...whenProvided(isOptional),
    IsString({ message: 'El color debe ser un texto.' }),
    Matches(CATALOG_RULES.COLOR_HEX_PATTERN, {
      message: 'El color debe tener el formato #RRGGBB.',
    }),
  );
}

export function SkuField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      example: 'AVC-NEG',
      maxLength: CATALOG_RULES.SKU_MAX_LENGTH,
      pattern: '^[A-Z0-9]+(?:-[A-Z0-9]+)*$',
    }),
    ...whenProvided(isOptional),
    IsString({ message: 'El SKU debe ser un texto.' }),
    MaxLength(CATALOG_RULES.SKU_MAX_LENGTH, {
      message: `El SKU no puede superar los ${CATALOG_RULES.SKU_MAX_LENGTH} caracteres.`,
    }),
    Matches(CATALOG_RULES.SKU_PATTERN, {
      message: 'El SKU solo puede tener mayúsculas, números y guiones.',
    }),
  );
}

export function StockField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      type: Number,
      example: 25,
      minimum: 0,
      maximum: CATALOG_RULES.MAX_STOCK,
    }),
    ...whenProvided(isOptional),
    IsInt({ message: 'El stock debe ser un número entero.' }),
    Min(0, { message: `El stock debe estar entre 0 y ${CATALOG_RULES.MAX_STOCK}.` }),
    Max(CATALOG_RULES.MAX_STOCK, {
      message: `El stock debe estar entre 0 y ${CATALOG_RULES.MAX_STOCK}.`,
    }),
  );
}

export function ImagesField(isOptional: boolean): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      required: !isOptional,
      type: [String],
      maxItems: CATALOG_RULES.MAX_IMAGES_PER_VARIANT,
      example: ['/images/products/aviador-clasico/negro-1.jpg'],
    }),
    ...whenProvided(isOptional),
    IsArray({ message: 'Las imágenes deben ser una lista.' }),
    ArrayMaxSize(CATALOG_RULES.MAX_IMAGES_PER_VARIANT, {
      message: `Cada variante admite hasta ${CATALOG_RULES.MAX_IMAGES_PER_VARIANT} imágenes.`,
    }),
    IsAssetUrl({ each: true, message: 'Cada imagen debe ser una URL válida.' }),
  );
}

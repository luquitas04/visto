import { CATALOG_RULES } from '@visto/contracts';
import { ValidateBy, type ValidationArguments, type ValidationOptions } from 'class-validator';
import { DUPLICATE_SKUS_MESSAGE, INVALID_PRICE_RANGE_MESSAGE } from '../catalog.constants.js';

export function isAssetUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > CATALOG_RULES.URL_MAX_LENGTH) {
    return false;
  }
  if (value.startsWith('/')) {
    return !value.startsWith('//') && !value.startsWith('/\\');
  }
  return value.startsWith('https://');
}

export function IsAssetUrl(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isAssetUrl',
      validator: {
        validate: isAssetUrl,
        defaultMessage: () =>
          `La URL debe empezar con "/" o "https://" y tener hasta ${CATALOG_RULES.URL_MAX_LENGTH} caracteres.`,
      },
    },
    options,
  );
}

export function hasUniqueSkus(value: unknown): boolean {
  if (!Array.isArray(value)) {
    return true;
  }
  const skus = (value as unknown[]).flatMap((variant) =>
    typeof variant === 'object' && variant !== null && 'sku' in variant ? [variant.sku] : [],
  );
  return new Set(skus).size === skus.length;
}

export function HasUniqueSkus(): PropertyDecorator {
  return ValidateBy({
    name: 'hasUniqueSkus',
    validator: { validate: hasUniqueSkus, defaultMessage: () => DUPLICATE_SKUS_MESSAGE },
  });
}

export function IsNotGreaterThanMaxPrice(): PropertyDecorator {
  return ValidateBy({
    name: 'isNotGreaterThanMaxPrice',
    validator: {
      validate: (value: unknown, args?: ValidationArguments): boolean => {
        const maxPrice = (args?.object as { maxPrice?: unknown } | undefined)?.maxPrice;
        return typeof value !== 'number' || typeof maxPrice !== 'number' || value <= maxPrice;
      },
      defaultMessage: () => INVALID_PRICE_RANGE_MESSAGE,
    },
  });
}

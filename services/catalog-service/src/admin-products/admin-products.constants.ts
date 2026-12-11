export const PRODUCT_SLUG_TAKEN_MESSAGE = 'Ya existe un producto con ese slug.';
export const SKU_TAKEN_MESSAGE = 'Ya existe una variante con ese SKU.';
export const MAX_VARIANTS_MESSAGE = 'El producto alcanzó el máximo de variantes.';
export const VARIANT_NOT_FOUND_MESSAGE = 'Variante no encontrada.';
const UNIQUE_CONSTRAINT_CODE = 'P2002';

export function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === UNIQUE_CONSTRAINT_CODE
  );
}

export const INVALID_QUANTITY_MESSAGE = 'La cantidad no es válida.';
export const VARIANT_NOT_FOUND_MESSAGE = 'La variante no existe.';
export const VARIANT_NOT_AVAILABLE_MESSAGE = 'La variante no está disponible.';
export const ITEM_NOT_IN_CART_MESSAGE = 'La variante no está en el carrito.';
export const MAX_ITEMS_REACHED_MESSAGE = 'El carrito alcanzó el máximo de productos distintos.';

export function buildInsufficientStockMessage(stock: number): string {
  return `Solo hay ${stock} unidades disponibles.`;
}

export function buildMaxQuantityMessage(maxQuantity: number): string {
  return `No podés agregar más de ${maxQuantity} unidades de una variante.`;
}

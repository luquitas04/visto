export const ORDER_NOT_FOUND_MESSAGE = 'Pedido no encontrado.';
export const PREVIOUS_ORDER_PAID_MESSAGE = 'Tu pedido anterior ya fue pagado. Revisá tus pedidos.';
export const EMPTY_CART_MESSAGE = 'El carrito está vacío.';
export const UNAVAILABLE_ITEMS_MESSAGE =
  'Hay productos no disponibles en el carrito. Revisalo antes de comprar.';
export const ORDER_ALREADY_PAID_MESSAGE = 'El pedido ya fue pagado y no se puede cancelar.';

export function buildInvalidTransitionMessage(from: string, to: string): string {
  return `No se puede pasar el pedido de ${from} a ${to}.`;
}

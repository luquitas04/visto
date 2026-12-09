const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export const TOO_MANY_ITEMS_MESSAGE = 'Se enviaron demasiados productos.';
export const INVALID_RESERVATION_MESSAGE = 'La reserva no es válida.';
export const STOCK_UNAVAILABLE_MESSAGE = 'No hay stock suficiente para uno o más productos.';
export const RESERVATION_NOT_FOUND_MESSAGE = 'Reserva no encontrada.';
export const RESERVATION_ALREADY_CONFIRMED_MESSAGE = 'La reserva ya fue confirmada.';
export const RESERVATION_ALREADY_RELEASED_MESSAGE = 'La reserva ya fue liberada.';

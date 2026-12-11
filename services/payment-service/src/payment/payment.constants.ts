export const TOTAL_MISMATCH_MESSAGE = 'El total del pago no coincide con los ítems.';
export const INVALID_ITEMS_MESSAGE = 'Los ítems del pago no son válidos.';
export const PAYMENT_ALREADY_PROCESSED_MESSAGE = 'El pago de este pedido ya fue procesado.';
export const ORDER_ID_PLACEHOLDER = '{ORDER_ID}';
export const MIN_SESSION_LIFETIME_MINUTES = 31;
export const MILLISECONDS_PER_MINUTE = 60_000;
export const MILLISECONDS_PER_SECOND = 1000;
export const UNIQUE_CONSTRAINT_CODE = 'P2002';
export const CHECKOUT_IDEMPOTENCY_PREFIX = 'checkout-session-';
export const WEBHOOK_EVENT_TYPES = {
  SESSION_COMPLETED: 'checkout.session.completed',
  ASYNC_PAYMENT_SUCCEEDED: 'checkout.session.async_payment_succeeded',
  ASYNC_PAYMENT_FAILED: 'checkout.session.async_payment_failed',
  SESSION_EXPIRED: 'checkout.session.expired',
} as const;

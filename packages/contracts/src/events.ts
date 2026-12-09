export const EVENTS = {
  ORDER_CREATED: 'order.created',
  PAYMENT_SUCCEEDED: 'payment.succeeded',
  PAYMENT_FAILED: 'payment.failed',
  STOCK_LOW_REACHED: 'stock.low-reached',
  STOCK_DEPLETED: 'stock.depleted',
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

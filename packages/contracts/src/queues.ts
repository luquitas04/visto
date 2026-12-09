export const QUEUES = {
  AUTH: 'auth_queue',
  CATALOG: 'catalog_queue',
  CART: 'cart_queue',
  ORDER: 'order_queue',
  PAYMENT: 'payment_queue',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

import { QUEUES, type QueueName } from './queues';

export const EVENTS = {
  ORDER_CREATED: 'order.created',
  PAYMENT_SUCCEEDED: 'payment.succeeded',
  PAYMENT_FAILED: 'payment.failed',
  STOCK_LOW_REACHED: 'stock.low-reached',
  STOCK_DEPLETED: 'stock.depleted',
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

export const EVENT_SUBSCRIBERS: Readonly<Record<EventName, readonly QueueName[]>> = {
  [EVENTS.ORDER_CREATED]: [],
  [EVENTS.PAYMENT_SUCCEEDED]: [QUEUES.ORDER],
  [EVENTS.PAYMENT_FAILED]: [QUEUES.ORDER],
  [EVENTS.STOCK_LOW_REACHED]: [],
  [EVENTS.STOCK_DEPLETED]: [],
};

import { type OrderCancelReason, OrderStatus } from '@visto/contracts';
import { api, bearer } from './api';
import {
  EXPIRATION_POLL_INTERVAL_MS,
  EXPIRATION_TIMEOUT_MS,
  ORDER_QUANTITY,
  POLL_TIMEOUT_MS,
} from './env';
import { pollUntil } from './poll';

export interface CreatedOrder {
  orderId: string;
  checkoutUrl: string;
  expiresAt: string;
  sessionId: string;
}

export interface OrderBody {
  status: OrderStatus;
  cancelReason: OrderCancelReason | null;
}

export async function addToCart(token: string, variantId: string): Promise<void> {
  await api()
    .post('/cart/items')
    .set('authorization', bearer(token))
    .send({ variantId, quantity: ORDER_QUANTITY })
    .expect(201);
}

export async function createOrder(token: string, variantId: string): Promise<CreatedOrder> {
  await addToCart(token, variantId);
  const response = await api().post('/orders').set('authorization', bearer(token)).expect(201);
  const body = response.body as Omit<CreatedOrder, 'sessionId'>;
  const sessionId = new URL(body.checkoutUrl).pathname.split('/').pop() ?? '';
  return { ...body, sessionId };
}

export function getOrder(
  token: string,
  orderId: string,
): ReturnType<ReturnType<typeof api>['get']> {
  return api().get(`/orders/${orderId}`).set('authorization', bearer(token));
}

export async function waitForOrder(
  token: string,
  orderId: string,
  isDone: (order: OrderBody) => boolean,
  timeoutMs: number = POLL_TIMEOUT_MS,
  intervalMs?: number,
): Promise<OrderBody> {
  const response = await pollUntil(
    () => getOrder(token, orderId),
    (value) => isDone(value.body as OrderBody),
    timeoutMs,
    intervalMs,
  );
  return response.body as OrderBody;
}

export function waitForExpiration(token: string, orderId: string): Promise<OrderBody> {
  return waitForOrder(
    token,
    orderId,
    (order) => order.status === OrderStatus.CANCELLED,
    EXPIRATION_TIMEOUT_MS,
    EXPIRATION_POLL_INTERVAL_MS,
  );
}

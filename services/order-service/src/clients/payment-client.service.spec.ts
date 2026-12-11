import { ExpireCheckoutSessionOutcome, PAYMENT_PATTERNS } from '@visto/contracts';
import { of } from 'rxjs';
import { PAYMENT_UNAVAILABLE_MESSAGE } from './clients.constants.js';
import { PaymentClient } from './payment-client.service.js';
import {
  NEVER,
  buildClientDeps,
  catchRpcError,
  meta,
  throwError,
} from './rpc-client.testing.js';

function build(response: Parameters<typeof buildClientDeps>[0]) {
  const deps = buildClientDeps(response);
  return { ...deps, client: new PaymentClient(deps.proxy, deps.config, deps.pinoLogger) };
}

describe('PaymentClient', () => {
  const payload = {
    orderId: 'o1',
    items: [{ name: 'Gafas', unitPrice: 1000, quantity: 1, imageUrl: null }],
    total: 1000,
    expiresAt: '2026-01-01T00:00:00.000Z',
  };

  it('creates a checkout session forwarding pattern, payload and meta', async () => {
    const session = { paymentId: 'p1', sessionId: 's1', checkoutUrl: 'u', expiresAt: 'e' };
    const { client, send } = build(of(session));
    await expect(client.createCheckoutSession(payload, meta)).resolves.toEqual(session);
    expect(send).toHaveBeenCalledWith(PAYMENT_PATTERNS.CREATE_CHECKOUT_SESSION, {
      meta,
      data: payload,
    });
  });

  it('expires a checkout session forwarding pattern, payload and meta', async () => {
    const result = { orderId: 'o1', outcome: ExpireCheckoutSessionOutcome.EXPIRED };
    const { client, send } = build(of(result));
    await expect(client.expireCheckoutSession({ orderId: 'o1' }, meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(PAYMENT_PATTERNS.EXPIRE_CHECKOUT_SESSION, {
      meta,
      data: { orderId: 'o1' },
    });
  });

  it('rethrows a remote error with the same status and message', async () => {
    const body = { statusCode: 400, message: 'Inválido', error: 'Bad Request' };
    const { client } = build(throwError(() => body));
    const error = await catchRpcError(client.createCheckoutSession(payload, meta));
    expect(error.getError()).toEqual(body);
  });

  it('maps a timeout to 503 with the payment message', async () => {
    const { client, logger } = build(NEVER);
    const error = await catchRpcError(client.expireCheckoutSession({ orderId: 'o1' }, meta));
    expect(error.getError()).toMatchObject({
      statusCode: 503,
      message: PAYMENT_UNAVAILABLE_MESSAGE,
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('maps unknown errors to 503', async () => {
    const { client } = build(throwError(() => new Error('boom')));
    const error = await catchRpcError(client.createCheckoutSession(payload, meta));
    expect(error.getError()).toMatchObject({ statusCode: 503 });
  });
});

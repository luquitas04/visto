import { CART_PATTERNS } from '@visto/contracts';
import { of } from 'rxjs';
import { CartClient } from './cart-client.service.js';
import { CART_UNAVAILABLE_MESSAGE } from './clients.constants.js';
import {
  NEVER,
  buildClientDeps,
  catchRpcError,
  meta,
  throwError,
} from './rpc-client.testing.js';

function build(response: Parameters<typeof buildClientDeps>[0]) {
  const deps = buildClientDeps(response);
  return { ...deps, client: new CartClient(deps.proxy, deps.config, deps.pinoLogger) };
}

describe('CartClient', () => {
  const cart = { items: [], itemCount: 0, subtotal: 0, hasUnavailableItems: false };

  it('gets the cart forwarding pattern and meta', async () => {
    const { client, send } = build(of(cart));
    await expect(client.getCart(meta)).resolves.toEqual(cart);
    expect(send).toHaveBeenCalledWith(CART_PATTERNS.GET, { meta, data: {} });
  });

  it('clears the cart forwarding pattern and meta', async () => {
    const { client, send } = build(of(cart));
    await expect(client.clearCart(meta)).resolves.toEqual(cart);
    expect(send).toHaveBeenCalledWith(CART_PATTERNS.CLEAR, { meta, data: {} });
  });

  it('rethrows a remote error with the same status and message', async () => {
    const body = { statusCode: 404, message: 'No existe', error: 'Not Found' };
    const { client } = build(throwError(() => body));
    const error = await catchRpcError(client.getCart(meta));
    expect(error.getError()).toEqual(body);
  });

  it('maps a timeout to 503 with the cart message', async () => {
    const { client, logger } = build(NEVER);
    const error = await catchRpcError(client.clearCart(meta));
    expect(error.getError()).toMatchObject({
      statusCode: 503,
      message: CART_UNAVAILABLE_MESSAGE,
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('maps unknown errors to 503', async () => {
    const { client } = build(throwError(() => new Error('boom')));
    const error = await catchRpcError(client.getCart(meta));
    expect(error.getError()).toMatchObject({ statusCode: 503 });
  });
});

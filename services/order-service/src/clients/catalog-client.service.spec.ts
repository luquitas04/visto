import { CATALOG_PATTERNS, ReservationStatus } from '@visto/contracts';
import { of } from 'rxjs';
import { CATALOG_UNAVAILABLE_MESSAGE } from './clients.constants.js';
import { CatalogClient } from './catalog-client.service.js';
import {
  NEVER,
  buildClientDeps,
  catchRpcError,
  meta,
  throwError,
} from './rpc-client.testing.js';

function build(response: Parameters<typeof buildClientDeps>[0]) {
  const deps = buildClientDeps(response);
  return { ...deps, client: new CatalogClient(deps.proxy, deps.config, deps.pinoLogger) };
}

describe('CatalogClient', () => {
  const result = { orderId: 'o1', status: ReservationStatus.RESERVED };

  it('reserves stock forwarding pattern, payload and meta', async () => {
    const { client, send } = build(of(result));
    const payload = { orderId: 'o1', items: [{ variantId: 'v1', quantity: 2 }] };
    await expect(client.reserveStock(payload, meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(CATALOG_PATTERNS.RESERVE_STOCK, { meta, data: payload });
  });

  it('releases stock forwarding pattern, payload and meta', async () => {
    const { client, send } = build(of(result));
    await expect(client.releaseStock({ orderId: 'o1' }, meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(CATALOG_PATTERNS.RELEASE_STOCK, {
      meta,
      data: { orderId: 'o1' },
    });
  });

  it('confirms stock forwarding pattern, payload and meta', async () => {
    const { client, send } = build(of(result));
    await expect(client.confirmStock({ orderId: 'o1' }, meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(CATALOG_PATTERNS.CONFIRM_STOCK, {
      meta,
      data: { orderId: 'o1' },
    });
  });

  it('rethrows a remote error with the same status and message', async () => {
    const body = { statusCode: 409, message: 'Sin stock', error: 'Conflict' };
    const { client, logger } = build(throwError(() => body));
    const error = await catchRpcError(client.reserveStock({ orderId: 'o1', items: [] }, meta));
    expect(error.getError()).toEqual(body);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('maps a timeout to 503 and logs', async () => {
    const { client, logger } = build(NEVER);
    const error = await catchRpcError(client.releaseStock({ orderId: 'o1' }, meta));
    expect(error.getError()).toEqual({
      statusCode: 503,
      message: CATALOG_UNAVAILABLE_MESSAGE,
      error: 'Service Unavailable',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('maps unknown errors to 503 and logs the original error', async () => {
    const original = new Error('connection refused');
    const { client, logger } = build(throwError(() => original));
    const error = await catchRpcError(client.confirmStock({ orderId: 'o1' }, meta));
    expect(error.getError()).toMatchObject({ statusCode: 503 });
    expect(logger.error).toHaveBeenCalledWith(
      { err: original, pattern: CATALOG_PATTERNS.CONFIRM_STOCK, correlationId: 'corr-1' },
      expect.any(String),
    );
  });
});

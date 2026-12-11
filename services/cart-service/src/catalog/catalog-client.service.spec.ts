import { jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import { RpcException, type ClientProxy } from '@nestjs/microservices';
import { CATALOG_PATTERNS, Role, type MessageMeta } from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { NEVER, Observable, of, throwError } from 'rxjs';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { CATALOG_UNAVAILABLE_MESSAGE } from './catalog.constants.js';
import { CatalogClient } from './catalog-client.service.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };

function buildSetup(response: Observable<unknown>) {
  const send = jest.fn<(pattern: string, message: unknown) => Observable<unknown>>(() => response);
  const logger = { setContext: jest.fn(), error: jest.fn() };
  const config = { get: jest.fn(() => 20) } as unknown as ConfigService<EnvironmentVariables, true>;
  const client = new CatalogClient(
    { send } as unknown as ClientProxy,
    config,
    logger as unknown as PinoLogger,
  );
  return { client, send, logger };
}

async function catchRpcError(promise: Promise<unknown>): Promise<RpcException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RpcException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected promise to reject');
}

describe('CatalogClient', () => {
  it('forwards variant ids, pattern and meta', async () => {
    const result = [{ id: 'v1' }];
    const { client, send } = buildSetup(of(result));
    await expect(client.getVariants(['v1'], meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(CATALOG_PATTERNS.GET_VARIANTS, {
      meta,
      data: { variantIds: ['v1'] },
    });
  });

  it('forwards product ids, pattern and meta', async () => {
    const result = [{ id: 'p1' }];
    const { client, send } = buildSetup(of(result));
    await expect(client.getProductSummaries(['p1'], meta)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledWith(CATALOG_PATTERNS.GET_PRODUCT_SUMMARIES, {
      meta,
      data: { productIds: ['p1'] },
    });
  });

  it('rethrows a remote error with the same status and message', async () => {
    const body = { statusCode: 404, message: 'No existe', error: 'Not Found' };
    const { client, logger } = buildSetup(throwError(() => body));
    const error = await catchRpcError(client.getVariants(['v1'], meta));
    expect(error.getError()).toEqual(body);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('maps a timeout to 503 and logs the cause', async () => {
    const { client, logger } = buildSetup(NEVER);
    const error = await catchRpcError(client.getProductSummaries(['p1'], meta));
    expect(error.getError()).toEqual({
      statusCode: 503,
      message: CATALOG_UNAVAILABLE_MESSAGE,
      error: 'Service Unavailable',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('maps unknown errors to 503 and logs the original error', async () => {
    const original = new Error('connection refused');
    const { client, logger } = buildSetup(throwError(() => original));
    const error = await catchRpcError(client.getVariants(['v1'], meta));
    expect(error.getError()).toMatchObject({
      statusCode: 503,
      message: CATALOG_UNAVAILABLE_MESSAGE,
    });
    expect(logger.error).toHaveBeenCalledWith(
      { err: original, pattern: CATALOG_PATTERNS.GET_VARIANTS, correlationId: 'corr-1' },
      expect.any(String),
    );
  });
});

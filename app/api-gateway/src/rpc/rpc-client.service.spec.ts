import { jest } from '@jest/globals';
import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ClientProxy } from '@nestjs/microservices';
import { QUEUES, type MessageMeta } from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { NEVER, Observable, of, throwError } from 'rxjs';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { SERVICE_TIMEOUT_MESSAGE, SERVICE_UNAVAILABLE_MESSAGE } from './rpc.constants.js';
import { RpcClient } from './rpc-client.service.js';

const meta: MessageMeta = { correlationId: 'corr-1' };

function buildSetup(response: Observable<unknown>) {
  const send = jest.fn<(pattern: string, message: unknown) => Observable<unknown>>(() => response);
  const authClient = { send } as unknown as ClientProxy;
  const otherClient = { send: jest.fn() } as unknown as ClientProxy;
  const logger = {
    setContext: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  };
  const config = { get: jest.fn(() => 50) } as unknown as ConfigService<EnvironmentVariables, true>;
  const client = new RpcClient(
    authClient,
    otherClient,
    otherClient,
    otherClient,
    otherClient,
    config,
    logger as unknown as PinoLogger,
  );
  return { client, send, logger };
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

describe('RpcClient', () => {
  it('sends the envelope with the pattern and returns the data', async () => {
    const { client, send } = buildSetup(of({ id: 'u1' }));
    const result = await client.send(QUEUES.AUTH, 'auth.login', { email: 'a@b.c' }, meta);
    expect(result).toEqual({ id: 'u1' });
    expect(send).toHaveBeenCalledWith('auth.login', { meta, data: { email: 'a@b.c' } });
  });

  it('maps a timeout to 503 with a Spanish message', async () => {
    const { client } = buildSetup(NEVER);
    const error = await catchError(client.send(QUEUES.AUTH, 'auth.login', {}, meta));
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as HttpException).getStatus()).toBe(503);
    expect((error as HttpException).getResponse()).toEqual({
      statusCode: 503,
      message: SERVICE_TIMEOUT_MESSAGE,
      error: 'Service Unavailable',
    });
  });

  it.each([
    [404, 'Not Found'],
    [409, 'Conflict'],
    [401, 'Unauthorized'],
  ])('maps an RpcErrorBody %i to an HttpException with the same body', async (statusCode, name) => {
    const body = { statusCode, message: 'Algo falló', error: name };
    const { client, logger } = buildSetup(throwError(() => body));
    const error = await catchError(client.send(QUEUES.AUTH, 'auth.login', {}, meta));
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(statusCode);
    expect((error as HttpException).getResponse()).toEqual(body);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('maps unknown errors to 503 and logs the original error', async () => {
    const original = new Error('connection refused');
    const { client, logger } = buildSetup(throwError(() => original));
    const error = await catchError(client.send(QUEUES.AUTH, 'auth.login', {}, meta));
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as HttpException).getResponse()).toEqual({
      statusCode: 503,
      message: SERVICE_UNAVAILABLE_MESSAGE,
      error: 'Service Unavailable',
    });
    expect(logger.error).toHaveBeenCalledWith(
      { err: original, queue: QUEUES.AUTH, pattern: 'auth.login', correlationId: 'corr-1' },
      expect.any(String),
    );
  });

  it('treats a malformed response body as a 503', async () => {
    const { client } = buildSetup(throwError(() => ({ statusCode: 'x' })));
    const error = await catchError(client.send(QUEUES.AUTH, 'auth.login', {}, meta));
    expect((error as HttpException).getStatus()).toBe(503);
  });
});

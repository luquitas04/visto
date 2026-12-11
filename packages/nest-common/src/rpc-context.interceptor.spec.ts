import { jest } from '@jest/globals';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import type { PinoLogger, RunInContextOptions } from 'nestjs-pino';
import { lastValueFrom, of, throwError } from 'rxjs';
import { RpcContextInterceptor } from './rpc-context.interceptor.js';

function buildContext(data: unknown, type = 'rpc') {
  const ack = jest.fn();
  const message = { content: 'raw' };
  const rmqContext = {
    getChannelRef: () => ({ ack }),
    getMessage: () => message,
    getPattern: () => 'auth.register',
  };
  const context = {
    getType: () => type,
    switchToRpc: () => ({ getContext: () => rmqContext, getData: () => data }),
  } as unknown as ExecutionContext;
  return { context, ack, message };
}

function buildLogger() {
  const bindings: Array<RunInContextOptions['bindings']> = [];
  const info = jest.fn();
  const logger = {
    info,
    runInContext: (fn: () => unknown, options?: RunInContextOptions) => {
      bindings.push(options?.bindings);
      return fn();
    },
  } as unknown as PinoLogger;
  return { logger, bindings, info };
}

const validData = { meta: { correlationId: 'corr-1' }, data: {} };

describe('RpcContextInterceptor', () => {
  it('acks once and binds the correlation id on success', async () => {
    const { logger, bindings, info } = buildLogger();
    const { context, ack, message } = buildContext(validData);
    const handler: CallHandler = { handle: () => of('ok') };

    const result = await lastValueFrom(
      new RpcContextInterceptor(logger).intercept(context, handler),
    );

    expect(result).toBe('ok');
    expect(bindings).toEqual([{ correlationId: 'corr-1' }]);
    expect(ack).toHaveBeenCalledTimes(1);
    expect(ack).toHaveBeenCalledWith(message);
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('acks once when the handler fails', async () => {
    const { logger } = buildLogger();
    const { context, ack } = buildContext(validData);
    const failure = new Error('boom');
    const handler: CallHandler = { handle: () => throwError(() => failure) };

    await expect(
      lastValueFrom(new RpcContextInterceptor(logger).intercept(context, handler)),
    ).rejects.toBe(failure);

    expect(ack).toHaveBeenCalledTimes(1);
  });

  it('works without a correlation id in the payload', async () => {
    const { logger, bindings } = buildLogger();
    const { context, ack } = buildContext({});
    const handler: CallHandler = { handle: () => of(1) };

    await lastValueFrom(new RpcContextInterceptor(logger).intercept(context, handler));

    expect(bindings).toEqual([{ correlationId: undefined }]);
    expect(ack).toHaveBeenCalledTimes(1);
  });

  it('reads the correlation id from an event message and acks once', async () => {
    const { logger, bindings } = buildLogger();
    const event = { eventId: 'e1', occurredAt: 't', correlationId: 'corr-evt', data: {} };
    const { context, ack } = buildContext(event);
    const handler: CallHandler = { handle: () => of(undefined) };

    await lastValueFrom(new RpcContextInterceptor(logger).intercept(context, handler));

    expect(bindings).toEqual([{ correlationId: 'corr-evt' }]);
    expect(ack).toHaveBeenCalledTimes(1);
  });

  it('does nothing outside the rpc context', async () => {
    const { logger, bindings } = buildLogger();
    const { context, ack } = buildContext(validData, 'http');
    const handler: CallHandler = { handle: () => of('http') };

    const result = await lastValueFrom(
      new RpcContextInterceptor(logger).intercept(context, handler),
    );

    expect(result).toBe('http');
    expect(bindings).toHaveLength(0);
    expect(ack).not.toHaveBeenCalled();
  });
});

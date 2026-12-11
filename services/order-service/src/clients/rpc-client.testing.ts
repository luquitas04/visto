import { jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import { RpcException, type ClientProxy } from '@nestjs/microservices';
import { Role, type MessageMeta } from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { NEVER, type Observable, throwError } from 'rxjs';
import type { EnvironmentVariables } from '../config/env.validation.js';

export const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1', role: Role.CUSTOMER };

export function buildClientDeps(response: Observable<unknown>) {
  const send = jest.fn<(pattern: string, message: unknown) => Observable<unknown>>(() => response);
  const logger = { setContext: jest.fn(), error: jest.fn() };
  const config = { get: jest.fn(() => 20) } as unknown as ConfigService<EnvironmentVariables, true>;
  return {
    send,
    logger,
    config,
    proxy: { send } as unknown as ClientProxy,
    pinoLogger: logger as unknown as PinoLogger,
  };
}

export async function catchRpcError(promise: Promise<unknown>): Promise<RpcException> {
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

export { NEVER, throwError };

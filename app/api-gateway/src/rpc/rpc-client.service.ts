import { HttpException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientProxy } from '@nestjs/microservices';
import { QUEUES, type MessageMeta, type QueueName } from '@visto/contracts';
import { RpcCallError, sendRpc } from '@visto/nest-common';
import { PinoLogger } from 'nestjs-pino';
import type { EnvironmentVariables } from '../config/env.validation.js';
import {
  RPC_CLIENT_TOKENS,
  SERVICE_TIMEOUT_MESSAGE,
  SERVICE_UNAVAILABLE_MESSAGE,
} from './rpc.constants.js';

@Injectable()
export class RpcClient {
  private readonly clients: Record<QueueName, ClientProxy>;
  private readonly timeoutMs: number;

  constructor(
    @Inject(RPC_CLIENT_TOKENS[QUEUES.AUTH]) authClient: ClientProxy,
    @Inject(RPC_CLIENT_TOKENS[QUEUES.CATALOG]) catalogClient: ClientProxy,
    @Inject(RPC_CLIENT_TOKENS[QUEUES.CART]) cartClient: ClientProxy,
    @Inject(RPC_CLIENT_TOKENS[QUEUES.ORDER]) orderClient: ClientProxy,
    @Inject(RPC_CLIENT_TOKENS[QUEUES.PAYMENT]) paymentClient: ClientProxy,
    config: ConfigService<EnvironmentVariables, true>,
    private readonly logger: PinoLogger,
  ) {
    this.clients = {
      [QUEUES.AUTH]: authClient,
      [QUEUES.CATALOG]: catalogClient,
      [QUEUES.CART]: cartClient,
      [QUEUES.ORDER]: orderClient,
      [QUEUES.PAYMENT]: paymentClient,
    };
    this.timeoutMs = config.get('RPC_TIMEOUT_MS', { infer: true });
    this.logger.setContext(RpcClient.name);
  }

  async send<TResult, TData>(
    queue: QueueName,
    pattern: string,
    data: TData,
    meta: MessageMeta,
  ): Promise<TResult> {
    try {
      return await sendRpc<TResult, TData>(
        this.clients[queue],
        pattern,
        data,
        meta,
        this.timeoutMs,
      );
    } catch (error) {
      throw this.mapError(error, queue, pattern, meta.correlationId);
    }
  }

  private mapError(
    error: unknown,
    queue: QueueName,
    pattern: string,
    correlationId: string,
  ): HttpException {
    if (error instanceof RpcCallError && error.kind === 'timeout') {
      this.logger.warn({ queue, pattern, correlationId }, 'RPC call timed out');
      return new ServiceUnavailableException(SERVICE_TIMEOUT_MESSAGE);
    }
    if (error instanceof RpcCallError && error.kind === 'remote' && error.body) {
      const { statusCode, message, error: reason } = error.body;
      return new HttpException({ statusCode, message, error: reason }, statusCode);
    }
    const cause = error instanceof RpcCallError ? error.cause : error;
    this.logger.error({ err: cause, queue, pattern, correlationId }, 'RPC call failed');
    return new ServiceUnavailableException(SERVICE_UNAVAILABLE_MESSAGE);
  }
}

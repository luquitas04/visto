import { HttpException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientProxy } from '@nestjs/microservices';
import {
  isRpcErrorBody,
  QUEUES,
  type MessageMeta,
  type QueueName,
  type RpcMessage,
} from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import { firstValueFrom, TimeoutError, timeout } from 'rxjs';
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
    const message: RpcMessage<TData> = { meta, data };
    try {
      return await firstValueFrom(
        this.clients[queue]
          .send<TResult, RpcMessage<TData>>(pattern, message)
          .pipe(timeout(this.timeoutMs)),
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
    if (error instanceof TimeoutError) {
      this.logger.warn({ queue, pattern, correlationId }, 'RPC call timed out');
      return new ServiceUnavailableException(SERVICE_TIMEOUT_MESSAGE);
    }
    if (isRpcErrorBody(error)) {
      return new HttpException(
        { statusCode: error.statusCode, message: error.message, error: error.error },
        error.statusCode,
      );
    }
    this.logger.error({ err: error, queue, pattern, correlationId }, 'RPC call failed');
    return new ServiceUnavailableException(SERVICE_UNAVAILABLE_MESSAGE);
  }
}

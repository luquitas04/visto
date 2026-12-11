import { RpcException, type ClientProxy } from '@nestjs/microservices';
import type { MessageMeta } from '@visto/contracts';
import { RpcCallError, buildRpcErrorBody, createRpcError, sendRpc } from '@visto/nest-common';
import type { PinoLogger } from 'nestjs-pino';

const SERVICE_UNAVAILABLE_STATUS = 503;

export abstract class RpcClientBase {
  protected constructor(
    private readonly client: ClientProxy,
    private readonly timeoutMs: number,
    private readonly logger: PinoLogger,
    private readonly unavailableMessage: string,
    private readonly dependencyName: string,
  ) {}

  protected async call<TResult, TData>(
    pattern: string,
    data: TData,
    meta: MessageMeta,
  ): Promise<TResult> {
    try {
      return await sendRpc<TResult, TData>(this.client, pattern, data, meta, this.timeoutMs);
    } catch (error) {
      throw this.mapError(error, pattern, meta.correlationId);
    }
  }

  private mapError(error: unknown, pattern: string, correlationId: string): RpcException {
    if (error instanceof RpcCallError && error.kind === 'remote' && error.body) {
      return new RpcException(buildRpcErrorBody(error.body.statusCode, error.body.message));
    }
    const cause = error instanceof RpcCallError ? error.cause : error;
    this.logger.error({ err: cause, pattern, correlationId }, `${this.dependencyName} RPC call failed`);
    return createRpcError(SERVICE_UNAVAILABLE_STATUS, this.unavailableMessage);
  }
}

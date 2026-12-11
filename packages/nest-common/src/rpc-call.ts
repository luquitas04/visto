import type { ClientProxy } from '@nestjs/microservices';
import {
  isRpcErrorBody,
  type MessageMeta,
  type RpcErrorBody,
  type RpcMessage,
} from '@visto/contracts';
import { firstValueFrom, TimeoutError, timeout } from 'rxjs';

export type RpcCallErrorKind = 'timeout' | 'remote' | 'unavailable';

export class RpcCallError extends Error {
  constructor(
    readonly kind: RpcCallErrorKind,
    override readonly cause: unknown,
    readonly body?: RpcErrorBody,
  ) {
    super(`RPC call failed: ${kind}`);
    this.name = 'RpcCallError';
  }
}

export async function sendRpc<TResult, TData>(
  client: ClientProxy,
  pattern: string,
  data: TData,
  meta: MessageMeta,
  timeoutMs: number,
): Promise<TResult> {
  const message: RpcMessage<TData> = { meta, data };
  try {
    return await firstValueFrom(
      client.send<TResult, RpcMessage<TData>>(pattern, message).pipe(timeout(timeoutMs)),
    );
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw new RpcCallError('timeout', error);
    }
    if (isRpcErrorBody(error)) {
      throw new RpcCallError('remote', error, error);
    }
    throw new RpcCallError('unavailable', error);
  }
}

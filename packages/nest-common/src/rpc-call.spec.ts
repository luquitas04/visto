import type { ClientProxy } from '@nestjs/microservices';
import type { MessageMeta } from '@visto/contracts';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { jest } from '@jest/globals';
import { RpcCallError, sendRpc } from './rpc-call.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'u1' };

function buildClient(response: Observable<unknown>) {
  const send = jest.fn<(pattern: string, message: unknown) => Observable<unknown>>(() => response);
  return { client: { send } as unknown as ClientProxy, send };
}

async function catchCallError(promise: Promise<unknown>): Promise<RpcCallError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RpcCallError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected promise to reject');
}

describe('sendRpc', () => {
  it('sends the envelope and returns the data', async () => {
    const { client, send } = buildClient(of({ id: 1 }));
    await expect(sendRpc(client, 'a.b', { x: 1 }, meta, 50)).resolves.toEqual({ id: 1 });
    expect(send).toHaveBeenCalledWith('a.b', { meta, data: { x: 1 } });
  });

  it('fails with kind timeout when there is no response', async () => {
    const { client } = buildClient(NEVER);
    const error = await catchCallError(sendRpc(client, 'a.b', {}, meta, 20));
    expect(error.kind).toBe('timeout');
    expect(error.body).toBeUndefined();
  });

  it('fails with kind remote and the body for an RpcErrorBody', async () => {
    const body = { statusCode: 404, message: 'No existe', error: 'Not Found' };
    const { client } = buildClient(throwError(() => body));
    const error = await catchCallError(sendRpc(client, 'a.b', {}, meta, 50));
    expect(error.kind).toBe('remote');
    expect(error.body).toEqual(body);
    expect(error.cause).toBe(body);
  });

  it('fails with kind unavailable for a malformed body', async () => {
    const { client } = buildClient(throwError(() => ({ statusCode: 'x' })));
    const error = await catchCallError(sendRpc(client, 'a.b', {}, meta, 50));
    expect(error.kind).toBe('unavailable');
    expect(error.body).toBeUndefined();
  });

  it('fails with kind unavailable and keeps the cause for unknown errors', async () => {
    const original = new Error('connection refused');
    const { client } = buildClient(throwError(() => original));
    const error = await catchCallError(sendRpc(client, 'a.b', {}, meta, 50));
    expect(error.kind).toBe('unavailable');
    expect(error.cause).toBe(original);
  });
});

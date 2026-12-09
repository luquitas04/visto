import { isRpcErrorBody } from '@visto/contracts';
import { createRpcError } from './rpc-error.js';

describe('createRpcError', () => {
  it.each([
    [404, 'Not Found'],
    [409, 'Conflict'],
    [401, 'Unauthorized'],
  ])('builds a %i error body', (statusCode, reason) => {
    const error = createRpcError(statusCode, 'Mensaje.').getError();
    expect(isRpcErrorBody(error)).toBe(true);
    expect(error).toEqual({ statusCode, message: 'Mensaje.', error: reason });
  });
});

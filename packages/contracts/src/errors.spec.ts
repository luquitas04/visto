import { isRpcErrorBody } from './errors';

describe('isRpcErrorBody', () => {
  it('accepts a body with a string message', () => {
    expect(isRpcErrorBody({ statusCode: 404, message: 'Not found', error: 'Not Found' })).toBe(
      true,
    );
  });

  it('accepts a body with a list of messages', () => {
    expect(isRpcErrorBody({ statusCode: 400, message: ['a', 'b'], error: 'Bad Request' })).toBe(
      true,
    );
  });

  it.each([
    null,
    undefined,
    'error',
    42,
    {},
    { statusCode: '404', message: 'x', error: 'y' },
    { statusCode: 404.5, message: 'x', error: 'y' },
    { statusCode: 404, message: 1, error: 'y' },
    { statusCode: 404, message: ['x', 2], error: 'y' },
    { statusCode: 404, message: 'x' },
  ])('rejects %p', (value) => {
    expect(isRpcErrorBody(value)).toBe(false);
  });
});

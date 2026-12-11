import { HttpStatus } from '@nestjs/common';
import { INVALID_SESSION_MESSAGE, requireUserId } from './require-user-id.js';
import { RpcException } from '@nestjs/microservices';

describe('requireUserId', () => {
  it('returns the user id', () => {
    expect(requireUserId({ correlationId: 'c', userId: 'u1' })).toBe('u1');
  });

  it('throws a 401 when the user id is missing', () => {
    let thrown: unknown;
    try {
      requireUserId({ correlationId: 'c' });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(RpcException);
    expect((thrown as RpcException).getError()).toEqual({
      statusCode: HttpStatus.UNAUTHORIZED,
      message: INVALID_SESSION_MESSAGE,
      error: 'Unauthorized',
    });
  });
});

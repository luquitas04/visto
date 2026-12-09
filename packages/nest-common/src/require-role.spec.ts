import { HttpStatus } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { Role } from '@visto/contracts';
import { FORBIDDEN_MESSAGE, requireRole } from './require-role.js';

function capture(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('requireRole', () => {
  it('does nothing when the role matches', () => {
    expect(() => requireRole({ correlationId: 'c', role: Role.ADMIN }, Role.ADMIN)).not.toThrow();
  });

  it.each([[Role.CUSTOMER], [undefined]])('throws a 403 when the role is %s', (role) => {
    const thrown = capture(() => requireRole({ correlationId: 'c', role }, Role.ADMIN));
    expect(thrown).toBeInstanceOf(RpcException);
    expect((thrown as RpcException).getError()).toEqual({
      statusCode: HttpStatus.FORBIDDEN,
      message: FORBIDDEN_MESSAGE,
      error: 'Forbidden',
    });
  });
});

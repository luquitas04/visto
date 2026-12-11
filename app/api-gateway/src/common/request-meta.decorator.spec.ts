import { Role } from '@visto/contracts';
import type { Request } from 'express';
import { buildRequestMeta } from './request-meta.decorator.js';

describe('buildRequestMeta', () => {
  it('returns only the correlation id when there is no user', () => {
    const req = { correlationId: 'corr-1' } as Request;
    expect(buildRequestMeta(req)).toEqual({ correlationId: 'corr-1' });
  });

  it('includes userId and role when the user is present', () => {
    const req = {
      correlationId: 'corr-2',
      user: { userId: 'u1', email: 'a@b.c', role: Role.ADMIN },
    } as Request;
    expect(buildRequestMeta(req)).toEqual({
      correlationId: 'corr-2',
      userId: 'u1',
      role: Role.ADMIN,
    });
  });
});

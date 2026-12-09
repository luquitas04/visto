import { jest } from '@jest/globals';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of, throwError } from 'rxjs';
import { PUBLIC_CACHE_CONTROL, PublicCacheInterceptor } from './public-cache.interceptor.js';

describe('PublicCacheInterceptor', () => {
  const interceptor = new PublicCacheInterceptor();
  const setHeader = jest.fn();
  const context = {
    switchToHttp: () => ({ getResponse: () => ({ setHeader }) }),
  } as unknown as ExecutionContext;

  beforeEach(() => {
    setHeader.mockReset();
  });

  it('sets Cache-Control when the handler succeeds', async () => {
    const handler: CallHandler = { handle: () => of({ ok: true }) };
    await expect(firstValueFrom(interceptor.intercept(context, handler))).resolves.toEqual({
      ok: true,
    });
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', PUBLIC_CACHE_CONTROL);
  });

  it('does not set Cache-Control when the handler fails', async () => {
    const handler: CallHandler = { handle: () => throwError(() => new Error('boom')) };
    await expect(firstValueFrom(interceptor.intercept(context, handler))).rejects.toThrow('boom');
    expect(setHeader).not.toHaveBeenCalled();
  });
});

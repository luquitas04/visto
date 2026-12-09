import { jest } from '@jest/globals';
import type { NextFunction, Request, Response } from 'express';
import { CORRELATION_ID_HEADER } from './correlation-id.js';
import { CorrelationIdMiddleware } from './correlation-id.middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function buildContext(headers: Record<string, string | string[]> = {}) {
  const setHeader = jest.fn();
  const next = jest.fn();
  const req = { headers } as unknown as Request;
  const res = { setHeader } as unknown as Response;
  return { req, res, setHeader, next: next as unknown as NextFunction, nextMock: next };
}

describe('CorrelationIdMiddleware', () => {
  const middleware = new CorrelationIdMiddleware();

  it('generates a correlation id when the header is absent', () => {
    const { req, res, setHeader, next, nextMock } = buildContext();
    middleware.use(req, res, next);
    expect(req.correlationId).toMatch(UUID_PATTERN);
    expect(setHeader).toHaveBeenCalledWith(CORRELATION_ID_HEADER, req.correlationId);
    expect(nextMock).toHaveBeenCalledTimes(1);
  });

  it('reuses the incoming correlation id', () => {
    const { req, res, setHeader, next } = buildContext({ [CORRELATION_ID_HEADER]: 'abc-123' });
    middleware.use(req, res, next);
    expect(req.correlationId).toBe('abc-123');
    expect(setHeader).toHaveBeenCalledWith(CORRELATION_ID_HEADER, 'abc-123');
  });

  it('keeps the same id when applied twice', () => {
    const { req, res, setHeader, next } = buildContext();
    middleware.use(req, res, next);
    const first = req.correlationId;
    middleware.use(req, res, next);
    expect(req.correlationId).toBe(first);
    expect(setHeader).toHaveBeenCalledTimes(1);
  });
});

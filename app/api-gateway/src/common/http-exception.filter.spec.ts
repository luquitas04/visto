import { jest } from '@jest/globals';
import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type { PinoLogger } from 'nestjs-pino';
import { HttpExceptionFilter, UNEXPECTED_ERROR_MESSAGE } from './http-exception.filter.js';

function buildSetup() {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ correlationId: 'corr-1' }),
    }),
  } as unknown as ArgumentsHost;
  const logger = { setContext: jest.fn(), error: jest.fn() };
  const filter = new HttpExceptionFilter(logger as unknown as PinoLogger);
  return { filter, host, status, json, logger };
}

describe('HttpExceptionFilter', () => {
  it('keeps the status and body of an HttpException with an object body', () => {
    const { filter, host, status, json } = buildSetup();
    filter.catch(new NotFoundException('Producto no encontrado'), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'Producto no encontrado',
      error: 'Not Found',
    });
  });

  it('keeps validation messages as an array', () => {
    const { filter, host, json } = buildSetup();
    filter.catch(new BadRequestException(['email must be an email']), host);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: ['email must be an email'],
      error: 'Bad Request',
    });
  });

  it('wraps a string body into the standard shape', () => {
    const { filter, host, status, json } = buildSetup();
    filter.catch(new HttpException('Cuenta bloqueada', 423), host);
    expect(status).toHaveBeenCalledWith(423);
    expect(json).toHaveBeenCalledWith({
      statusCode: 423,
      message: 'Cuenta bloqueada',
      error: 'Locked',
    });
  });

  it('returns a generic 500 and logs unknown errors with the correlation id', () => {
    const { filter, host, status, json, logger } = buildSetup();
    const original = new Error('boom');
    filter.catch(original, host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: UNEXPECTED_ERROR_MESSAGE,
      error: 'Internal Server Error',
    });
    expect(logger.error).toHaveBeenCalledWith(
      { err: original, correlationId: 'corr-1' },
      expect.any(String),
    );
  });
});

describe('HttpExceptionFilter extra properties', () => {
  it('keeps extra properties of the body and adds the standard shape', () => {
    const { filter, host, json } = buildSetup();
    filter.catch(new HttpException({ status: 'error', details: { rabbitmq: 'down' } }, 503), host);
    expect(json).toHaveBeenCalledWith({
      status: 'error',
      details: { rabbitmq: 'down' },
      statusCode: 503,
      message: 'Service Unavailable',
      error: 'Service Unavailable',
    });
  });
});

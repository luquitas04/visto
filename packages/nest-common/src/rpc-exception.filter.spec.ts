import { jest } from '@jest/globals';
import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import type { PinoLogger } from 'nestjs-pino';
import { lastValueFrom, type Observable } from 'rxjs';
import { RpcExceptionFilter } from './rpc-exception.filter.js';

const host = { getType: () => 'rpc' } as unknown as ArgumentsHost;

function buildFilter() {
  const error = jest.fn();
  const filter = new RpcExceptionFilter({ error } as unknown as PinoLogger);
  return { filter, error };
}

async function catchError(filter: RpcExceptionFilter, exception: unknown): Promise<unknown> {
  const result = filter.catch(exception, host) as Observable<never>;
  return lastValueFrom(result).catch((error: unknown) => error);
}

describe('RpcExceptionFilter', () => {
  it('rethrows an RpcException carrying an RpcErrorBody as is', async () => {
    const { filter, error } = buildFilter();
    const body = { statusCode: 409, message: 'Duplicado.', error: 'Conflict' };

    expect(await catchError(filter, new RpcException(body))).toBe(body);
    expect(error).not.toHaveBeenCalled();
  });

  it('converts an HttpException', async () => {
    const { filter } = buildFilter();

    expect(await catchError(filter, new NotFoundException('No existe.'))).toEqual({
      statusCode: 404,
      message: 'No existe.',
      error: 'Not Found',
    });
    expect(await catchError(filter, new BadRequestException(['a', 'b']))).toEqual({
      statusCode: 400,
      message: ['a', 'b'],
      error: 'Bad Request',
    });
  });

  it('passes through an HttpException whose response is an RpcErrorBody', async () => {
    const { filter } = buildFilter();
    const body = { statusCode: 403, message: 'Prohibido.', error: 'Forbidden' };

    expect(await catchError(filter, new HttpException(body, 403))).toEqual(body);
  });

  it('falls back to the exception message when the response has no usable message', async () => {
    const { filter } = buildFilter();

    expect(await catchError(filter, new HttpException('Texto plano.', 418))).toMatchObject({
      statusCode: 418,
      message: 'Texto plano.',
    });
    expect(await catchError(filter, new HttpException({ message: 5 }, 400))).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
    });
  });

  it('maps unknown errors to a 500 and logs the original', async () => {
    const { filter, error } = buildFilter();
    const failure = new Error('db exploded');

    expect(await catchError(filter, failure)).toEqual({
      statusCode: 500,
      message: 'Ocurrió un error inesperado.',
      error: 'Internal Server Error',
    });
    expect(error).toHaveBeenCalledWith({ err: failure }, expect.any(String));
  });

  it('maps an RpcException with a malformed error to a 500', async () => {
    const { filter } = buildFilter();

    expect(await catchError(filter, new RpcException('plain'))).toMatchObject({ statusCode: 500 });
  });
});

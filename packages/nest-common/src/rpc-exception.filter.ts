import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { RpcException } from '@nestjs/microservices';
import { isRpcErrorBody, type RpcErrorBody } from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import { type Observable, throwError } from 'rxjs';
import { buildRpcErrorBody } from './rpc-error.js';

const INTERNAL_ERROR_MESSAGE = 'Ocurrió un error inesperado.';

@Catch()
@Injectable()
export class RpcExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    super();
  }

  override catch(exception: unknown, host: ArgumentsHost): Observable<never> | void {
    if (host.getType() !== 'rpc') {
      super.catch(exception, host);
      return;
    }
    return throwError(() => this.toRpcErrorBody(exception));
  }

  private toRpcErrorBody(exception: unknown): RpcErrorBody {
    if (exception instanceof RpcException) {
      const error = exception.getError();
      if (isRpcErrorBody(error)) {
        return error;
      }
    }
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }
    this.logger.error({ err: exception }, 'Unhandled error in RPC handler');
    return buildRpcErrorBody(500, INTERNAL_ERROR_MESSAGE);
  }

  private fromHttpException(exception: HttpException): RpcErrorBody {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    if (isRpcErrorBody(response)) {
      return response;
    }
    if (typeof response === 'object' && response !== null && 'message' in response) {
      const { message } = response;
      if (
        typeof message === 'string' ||
        (Array.isArray(message) && message.every((item) => typeof item === 'string'))
      ) {
        return buildRpcErrorBody(statusCode, message);
      }
    }
    return buildRpcErrorBody(statusCode, exception.message);
  }
}

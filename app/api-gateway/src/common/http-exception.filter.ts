import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { isRpcErrorBody, type RpcErrorBody } from '@visto/contracts';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { STATUS_CODES } from 'node:http';

export const UNEXPECTED_ERROR_MESSAGE = 'Ocurrió un error inesperado.';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(HttpExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json(this.normalizeBody(exception.getResponse(), status));
      return;
    }

    this.logger.error(
      { err: exception, correlationId: request.correlationId },
      'Unhandled exception',
    );
    const body: RpcErrorBody = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: UNEXPECTED_ERROR_MESSAGE,
      error: 'Internal Server Error',
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }

  private normalizeBody(body: string | object, status: number): Record<string, unknown> {
    if (isRpcErrorBody(body)) {
      return { statusCode: body.statusCode, message: body.message, error: body.error };
    }
    const error = STATUS_CODES[status] ?? 'Error';
    if (typeof body === 'string') {
      return { statusCode: status, message: body, error };
    }
    const candidate = body as Record<string, unknown>;
    const message = candidate.message;
    const isValidMessage =
      typeof message === 'string' ||
      (Array.isArray(message) && message.every((item) => typeof item === 'string'));
    return {
      ...candidate,
      statusCode: status,
      message: isValidMessage ? message : error,
      error: typeof candidate.error === 'string' ? candidate.error : error,
    };
  }
}

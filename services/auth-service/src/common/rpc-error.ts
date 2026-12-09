import { RpcException } from '@nestjs/microservices';
import type { RpcErrorBody } from '@visto/contracts';
import { STATUS_CODES } from 'node:http';

const FALLBACK_REASON = 'Error';

export function getReasonPhrase(statusCode: number): string {
  return STATUS_CODES[statusCode] ?? FALLBACK_REASON;
}

export function buildRpcErrorBody(statusCode: number, message: string | string[]): RpcErrorBody {
  return { statusCode, message, error: getReasonPhrase(statusCode) };
}

export function createRpcError(statusCode: number, message: string): RpcException {
  return new RpcException(buildRpcErrorBody(statusCode, message));
}

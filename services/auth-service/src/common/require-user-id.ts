import { HttpStatus } from '@nestjs/common';
import type { MessageMeta } from '@visto/contracts';
import { createRpcError } from './rpc-error.js';

export const INVALID_SESSION_MESSAGE = 'Sesión inválida o vencida.';

export function requireUserId(meta: MessageMeta): string {
  if (!meta.userId) {
    throw createRpcError(HttpStatus.UNAUTHORIZED, INVALID_SESSION_MESSAGE);
  }
  return meta.userId;
}

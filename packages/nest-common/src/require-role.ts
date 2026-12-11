import { HttpStatus } from '@nestjs/common';
import type { MessageMeta, Role } from '@visto/contracts';
import { createRpcError } from './rpc-error.js';

export const FORBIDDEN_MESSAGE = 'No tenés permisos para esta acción.';

export function requireRole(meta: MessageMeta, role: Role): void {
  if (meta.role !== role) {
    throw createRpcError(HttpStatus.FORBIDDEN, FORBIDDEN_MESSAGE);
  }
}

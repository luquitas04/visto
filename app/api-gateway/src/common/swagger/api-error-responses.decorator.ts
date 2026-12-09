import { applyDecorators, HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import type { RpcErrorBody } from '@visto/contracts';
import { STATUS_CODES } from 'node:http';
import { INVALID_SESSION_MESSAGE } from '../guards/jwt-auth.guard.js';
import { FORBIDDEN_MESSAGE } from '../guards/roles.guard.js';
import { SERVICE_TIMEOUT_MESSAGE } from '../../rpc/rpc.constants.js';
import { ErrorResponseDto } from './error-response.dto.js';

export type DocumentedErrorStatus =
  | HttpStatus.BAD_REQUEST
  | HttpStatus.UNAUTHORIZED
  | HttpStatus.FORBIDDEN
  | HttpStatus.NOT_FOUND
  | HttpStatus.CONFLICT
  | HttpStatus.TOO_MANY_REQUESTS
  | HttpStatus.SERVICE_UNAVAILABLE;

export interface ErrorResponseDetails {
  status: DocumentedErrorStatus;
  description?: string;
  message?: string | string[];
}

export type ErrorResponseOption = DocumentedErrorStatus | ErrorResponseDetails;

export const DEFAULT_ERROR_RESPONSES: Record<
  DocumentedErrorStatus,
  { description: string; message: string | string[] }
> = {
  [HttpStatus.BAD_REQUEST]: {
    description: 'Datos inválidos.',
    message: ['El email no es válido.'],
  },
  [HttpStatus.UNAUTHORIZED]: {
    description: 'Sesión inválida o vencida.',
    message: INVALID_SESSION_MESSAGE,
  },
  [HttpStatus.FORBIDDEN]: {
    description: 'Sin permisos para esta acción.',
    message: FORBIDDEN_MESSAGE,
  },
  [HttpStatus.NOT_FOUND]: {
    description: 'Recurso no encontrado.',
    message: 'Recurso no encontrado.',
  },
  [HttpStatus.CONFLICT]: {
    description: 'Conflicto con el estado actual del recurso.',
    message: 'Conflicto con el estado actual del recurso.',
  },
  [HttpStatus.TOO_MANY_REQUESTS]: {
    description: 'Demasiadas solicitudes.',
    message: 'ThrottlerException: muchas solicitudes en un corto período de tiempo, vuelve a intentarlo más tarde.',
  },
  [HttpStatus.SERVICE_UNAVAILABLE]: {
    description: 'El servicio no respondió o no está disponible.',
    message: SERVICE_TIMEOUT_MESSAGE,
  },
};

export function ApiErrorResponses(
  ...options: ErrorResponseOption[]
): MethodDecorator & ClassDecorator {
  return applyDecorators(...options.map((option) => ApiResponse(buildErrorResponse(option))));
}

function buildErrorResponse(option: ErrorResponseOption): {
  status: DocumentedErrorStatus;
  description: string;
  type: typeof ErrorResponseDto;
  example: RpcErrorBody;
} {
  const details = typeof option === 'number' ? { status: option } : option;
  const defaults = DEFAULT_ERROR_RESPONSES[details.status];
  const description = details.description ?? defaults.description;
  return {
    status: details.status,
    description,
    type: ErrorResponseDto,
    example: {
      statusCode: details.status,
      message: details.message ?? (details.description ? description : defaults.message),
      error: STATUS_CODES[details.status] ?? 'Error',
    },
  };
}

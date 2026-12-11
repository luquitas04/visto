import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { MessageMeta } from '@visto/contracts';
import type { Request } from 'express';

export function buildRequestMeta(req: Request): MessageMeta {
  return {
    correlationId: req.correlationId,
    userId: req.user?.userId,
    role: req.user?.role,
  };
}

export const RequestMeta = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  buildRequestMeta(context.switchToHttp().getRequest<Request>()),
);

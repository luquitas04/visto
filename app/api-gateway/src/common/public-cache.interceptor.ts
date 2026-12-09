import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { type Observable, tap } from 'rxjs';

export const PUBLIC_CACHE_CONTROL = 'public, max-age=60';

@Injectable()
export class PublicCacheInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      tap(() => {
        response.setHeader('Cache-Control', PUBLIC_CACHE_CONTROL);
      }),
    );
  }
}

export const PublicCache = (): MethodDecorator & ClassDecorator =>
  UseInterceptors(PublicCacheInterceptor);

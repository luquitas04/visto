import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@visto/contracts';
import type { Request } from 'express';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { AuthenticatedUser } from '../authenticated-user.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

export const INVALID_SESSION_MESSAGE = 'Sesión inválida o vencida.';

const BEARER_PREFIX = 'Bearer ';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException(INVALID_SESSION_MESSAGE);
    }

    let claims: unknown;
    try {
      claims = await this.jwtService.verifyAsync<object>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException(INVALID_SESSION_MESSAGE);
    }

    request.user = this.toAuthenticatedUser(claims);
    return true;
  }

  private extractToken(request: Request): string | undefined {
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith(BEARER_PREFIX)) {
      return undefined;
    }
    const token = header.slice(BEARER_PREFIX.length).trim();
    return token === '' ? undefined : token;
  }

  private toAuthenticatedUser(claims: unknown): AuthenticatedUser {
    if (typeof claims !== 'object' || claims === null) {
      throw new UnauthorizedException(INVALID_SESSION_MESSAGE);
    }
    const { sub, email, role } = claims as Record<string, unknown>;
    if (
      typeof sub !== 'string' ||
      sub === '' ||
      typeof email !== 'string' ||
      email === '' ||
      !Object.values(Role).includes(role as Role)
    ) {
      throw new UnauthorizedException(INVALID_SESSION_MESSAGE);
    }
    return { userId: sub, email, role: role as Role };
  }
}

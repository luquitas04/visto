import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type AccessTokenClaims, type AuthTokens, Role } from '@visto/contracts';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { INVALID_SESSION_MESSAGE } from '../common/require-user-id.js';
import { createRpcError } from '../common/rpc-error.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const ACCESS_TOKEN_TTL_SECONDS = 900;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_TOKEN_BYTES = 32;

export interface RotationResult {
  user: User;
  tokens: AuthTokens;
}

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  generateRefreshToken(): string {
    return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async signAccessToken(user: User): Promise<string> {
    const claims: AccessTokenClaims = { sub: user.id, email: user.email, role: Role[user.role] };
    return this.jwtService.signAsync(claims);
  }

  async issueForLogin(user: User): Promise<AuthTokens> {
    const refreshToken = this.generateRefreshToken();
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashRefreshToken(refreshToken),
        familyId: randomUUID(),
        expiresAt: this.buildExpiration(),
      },
    });
    return this.buildTokens(user, refreshToken);
  }

  async rotate(rawToken: string): Promise<RotationResult> {
    const current = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hashRefreshToken(rawToken) },
      include: { user: true },
    });
    if (!current) {
      throw this.buildInvalidSessionError();
    }
    if (current.revokedAt) {
      throw await this.handleReuse(current.userId, current.familyId);
    }
    if (current.expiresAt.getTime() <= Date.now()) {
      throw this.buildInvalidSessionError();
    }

    const newRawToken = this.generateRefreshToken();
    const isRotated = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.refreshToken.updateMany({
        where: { id: current.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count === 0) {
        return false;
      }
      const created = await tx.refreshToken.create({
        data: {
          userId: current.userId,
          tokenHash: this.hashRefreshToken(newRawToken),
          familyId: current.familyId,
          expiresAt: this.buildExpiration(),
        },
      });
      await tx.refreshToken.update({
        where: { id: current.id },
        data: { replacedById: created.id },
      });
      return true;
    });

    if (!isRotated) {
      throw await this.handleReuse(current.userId, current.familyId);
    }
    return { user: current.user, tokens: await this.buildTokens(current.user, newRawToken) };
  }

  async revoke(rawToken: string, userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.hashRefreshToken(rawToken), userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async handleReuse(userId: string, familyId: string): Promise<Error> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.logger.warn({ userId, familyId }, 'Refresh token reuse detected, family revoked');
    return this.buildInvalidSessionError();
  }

  private buildInvalidSessionError(): Error {
    return createRpcError(HttpStatus.UNAUTHORIZED, INVALID_SESSION_MESSAGE);
  }

  private buildExpiration(): Date {
    return new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  }

  private async buildTokens(user: User, refreshToken: string): Promise<AuthTokens> {
    return {
      accessToken: await this.signAccessToken(user),
      refreshToken,
      accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}

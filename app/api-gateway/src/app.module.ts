import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import { assignCorrelationId } from './common/correlation-id.js';
import { CorrelationIdMiddleware } from './common/correlation-id.middleware.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { isLoginThrottled } from './common/login-throttled.decorator.js';
import {
  DEFAULT_THROTTLER_NAME,
  LOGIN_THROTTLER_NAME,
  THROTTLE_TTL_MS,
  TOO_MANY_REQUESTS_MESSAGE,
} from './common/throttler.constants.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { type EnvironmentVariables, NodeEnv, validate } from './config/env.validation.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { HealthModule } from './health/health.module.js';
import { RpcModule } from './rpc/rpc.module.js';
import { UsersModule } from './users/users.module.js';
import { WishlistModule } from './wishlist/wishlist.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          genReqId: (req: IncomingMessage, res: ServerResponse) => assignCorrelationId(req, res),
          redact: {
            paths: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken'],
            censor: '[REDACTED]',
          },
          transport:
            config.get('NODE_ENV', { infer: true }) === NodeEnv.DEVELOPMENT
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        throttlers: [
          {
            name: DEFAULT_THROTTLER_NAME,
            ttl: THROTTLE_TTL_MS,
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
            skipIf: isLoginThrottled,
          },
          {
            name: LOGIN_THROTTLER_NAME,
            ttl: THROTTLE_TTL_MS,
            limit: config.get('LOGIN_THROTTLE_LIMIT', { infer: true }),
            skipIf: (context) => !isLoginThrottled(context),
          },
        ],
        errorMessage: TOO_MANY_REQUESTS_MESSAGE,
      }),
    }),
    JwtModule.register({ global: true }),
    RpcModule,
    HealthModule,
    AuthModule,
    UsersModule,
    CatalogModule,
    CartModule,
    WishlistModule,
    OrdersModule,
    PaymentsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*path');
  }
}

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import {
  EventsModule,
  RpcContextInterceptor,
  RpcExceptionFilter,
  createLoggerModule,
} from '@visto/nest-common';
import { validate } from './config/env.validation.js';
import { HealthModule } from './health/health.module.js';
import { PaymentModule } from './payment/payment.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    createLoggerModule(),
    EventsModule.forRoot(),
    PrismaModule,
    PaymentModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RpcContextInterceptor },
    { provide: APP_FILTER, useClass: RpcExceptionFilter },
  ],
})
export class AppModule {}

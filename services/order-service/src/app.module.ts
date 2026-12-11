import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import {
  EventsModule,
  RpcContextInterceptor,
  RpcExceptionFilter,
  createLoggerModule,
} from '@visto/nest-common';
import { validate } from './config/env.validation.js';
import { PaymentEventsModule } from './events/payment-events.module.js';
import { ExpirationModule } from './expiration/expiration.module.js';
import { HealthModule } from './health/health.module.js';
import { OrderLifecycleModule } from './orders/order-lifecycle.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    createLoggerModule(),
    PrismaModule,
    HealthModule,
    OrderLifecycleModule,
    EventsModule.forRoot(),
    OrdersModule,
    ScheduleModule.forRoot(),
    PaymentEventsModule,
    ExpirationModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RpcContextInterceptor },
    { provide: APP_FILTER, useClass: RpcExceptionFilter },
  ],
})
export class AppModule {}

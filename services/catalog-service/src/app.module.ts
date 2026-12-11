import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { RpcContextInterceptor, RpcExceptionFilter, createLoggerModule } from '@visto/nest-common';
import { validate } from './config/env.validation.js';
import { AdminProductsModule } from './admin-products/admin-products.module.js';
import { CollectionsModule } from './collections/collections.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { StockModule } from './stock/stock.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    createLoggerModule(),
    PrismaModule,
    HealthModule,
    ProductsModule,
    CollectionsModule,
    AdminProductsModule,
    StockModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RpcContextInterceptor },
    { provide: APP_FILTER, useClass: RpcExceptionFilter },
  ],
})
export class AppModule {}

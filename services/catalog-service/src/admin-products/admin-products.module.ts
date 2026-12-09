import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module.js';
import { AdminProductsController } from './admin-products.controller.js';
import { AdminProductsService } from './admin-products.service.js';
import { AdminVariantsController } from './admin-variants.controller.js';
import { AdminVariantsService } from './admin-variants.service.js';

@Module({
  imports: [StockModule],
  controllers: [AdminProductsController, AdminVariantsController],
  providers: [AdminProductsService, AdminVariantsService],
})
export class AdminProductsModule {}

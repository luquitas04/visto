import { Module } from '@nestjs/common';
import { AdminProductsController } from './admin-products.controller.js';
import { CollectionsController } from './collections.controller.js';
import { ProductsController } from './products.controller.js';

@Module({ controllers: [ProductsController, CollectionsController, AdminProductsController] })
export class CatalogModule {}

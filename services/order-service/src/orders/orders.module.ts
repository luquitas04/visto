import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module.js';
import { OrderCreationService } from './order-creation.service.js';
import { OrderLifecycleModule } from './order-lifecycle.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { PendingOrderCanceller } from './pending-order-canceller.service.js';

@Module({
  imports: [ClientsModule, OrderLifecycleModule],
  controllers: [OrdersController],
  providers: [OrderCreationService, OrdersService, PendingOrderCanceller],
})
export class OrdersModule {}

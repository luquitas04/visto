import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module.js';
import { OrderLifecycleService } from './order-lifecycle.service.js';

@Module({
  imports: [ClientsModule],
  providers: [OrderLifecycleService],
  exports: [OrderLifecycleService],
})
export class OrderLifecycleModule {}

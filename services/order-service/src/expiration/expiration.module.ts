import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module.js';
import { OrderLifecycleModule } from '../orders/order-lifecycle.module.js';
import { ExpirationService } from './expiration.service.js';

@Module({
  imports: [ClientsModule, OrderLifecycleModule],
  providers: [ExpirationService],
})
export class ExpirationModule {}

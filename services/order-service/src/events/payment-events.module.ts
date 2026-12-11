import { Module } from '@nestjs/common';
import { OrderLifecycleModule } from '../orders/order-lifecycle.module.js';
import { PaymentEventsController } from './payment-events.controller.js';
import { PaymentEventsService } from './payment-events.service.js';

@Module({
  imports: [OrderLifecycleModule],
  controllers: [PaymentEventsController],
  providers: [PaymentEventsService],
})
export class PaymentEventsModule {}

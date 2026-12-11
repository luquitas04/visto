import { Module } from '@nestjs/common';
import { StripeModule } from '../stripe/stripe.module.js';
import { PaymentController } from './payment.controller.js';
import { PaymentService } from './payment.service.js';
import { WebhookService } from './webhook.service.js';

@Module({
  imports: [StripeModule],
  controllers: [PaymentController],
  providers: [PaymentService, WebhookService],
})
export class PaymentModule {}

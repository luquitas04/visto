import { Module } from '@nestjs/common';
import { PaymentsWebhookController } from './payments-webhook.controller.js';

@Module({ controllers: [PaymentsWebhookController] })
export class PaymentsModule {}

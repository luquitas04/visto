import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  PAYMENT_PATTERNS,
  type CheckoutSessionResult,
  type CreateCheckoutSessionPayload,
  type ExpireCheckoutSessionPayload,
  type ExpireCheckoutSessionResult,
  type HandleWebhookPayload,
  type HandleWebhookResult,
  type RpcMessage,
} from '@visto/contracts';
import { PaymentService } from './payment.service.js';
import { WebhookService } from './webhook.service.js';

@Controller()
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly webhookService: WebhookService,
  ) {}

  @MessagePattern(PAYMENT_PATTERNS.CREATE_CHECKOUT_SESSION)
  createCheckoutSession(
    @Payload() message: RpcMessage<CreateCheckoutSessionPayload>,
  ): Promise<CheckoutSessionResult> {
    return this.paymentService.createCheckoutSession(message.meta, message.data);
  }

  @MessagePattern(PAYMENT_PATTERNS.EXPIRE_CHECKOUT_SESSION)
  expireCheckoutSession(
    @Payload() message: RpcMessage<ExpireCheckoutSessionPayload>,
  ): Promise<ExpireCheckoutSessionResult> {
    return this.paymentService.expireCheckoutSession(message.data);
  }

  @MessagePattern(PAYMENT_PATTERNS.HANDLE_WEBHOOK)
  handleWebhook(@Payload() message: RpcMessage<HandleWebhookPayload>): Promise<HandleWebhookResult> {
    return this.webhookService.handleWebhook(message.meta, message.data);
  }
}

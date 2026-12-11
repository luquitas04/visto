import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import {
  EVENTS,
  PaymentFailureReason,
  type EventMessage,
  type PaymentFailedData,
  type PaymentSucceededData,
} from '@visto/contracts';
import { isEventMessage } from '@visto/nest-common';
import { PinoLogger } from 'nestjs-pino';
import { PaymentEventsService } from './payment-events.service.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function hasPaymentIds(data: unknown): data is Record<string, unknown> & {
  orderId: string;
  paymentId: string;
} {
  return isRecord(data) && typeof data.orderId === 'string' && typeof data.paymentId === 'string';
}

function isPaymentSucceeded(value: unknown): value is EventMessage<PaymentSucceededData> {
  return (
    isEventMessage(value) && hasPaymentIds(value.data) && typeof value.data.amount === 'number'
  );
}

function isPaymentFailed(value: unknown): value is EventMessage<PaymentFailedData> {
  return (
    isEventMessage(value) &&
    hasPaymentIds(value.data) &&
    Object.values<unknown>(PaymentFailureReason).includes(value.data.reason)
  );
}

@Controller()
export class PaymentEventsController {
  constructor(
    private readonly events: PaymentEventsService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(PaymentEventsController.name);
  }

  @EventPattern(EVENTS.PAYMENT_SUCCEEDED)
  async onPaymentSucceeded(@Payload() message: unknown): Promise<void> {
    if (!isPaymentSucceeded(message)) {
      this.logger.warn({ eventName: EVENTS.PAYMENT_SUCCEEDED }, 'Ignoring invalid event message');
      return;
    }
    await this.events.handlePaymentSucceeded(message);
  }

  @EventPattern(EVENTS.PAYMENT_FAILED)
  async onPaymentFailed(@Payload() message: unknown): Promise<void> {
    if (!isPaymentFailed(message)) {
      this.logger.warn({ eventName: EVENTS.PAYMENT_FAILED }, 'Ignoring invalid event message');
      return;
    }
    await this.events.handlePaymentFailed(message);
  }
}

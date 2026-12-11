import { HttpStatus, Injectable } from '@nestjs/common';
import {
  EVENTS,
  PaymentFailureReason,
  type HandleWebhookPayload,
  type HandleWebhookResult,
  type MessageMeta,
  type PaymentFailedData,
  type PaymentSucceededData,
} from '@visto/contracts';
import { EventPublisher, createRpcError } from '@visto/nest-common';
import { PinoLogger } from 'nestjs-pino';
import { PaymentStatus } from '../generated/prisma/enums.js';
import type { Payment } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StripeGateway } from '../stripe/stripe.gateway.js';
import type { StripeWebhookEvent, StripeWebhookSession } from '../stripe/stripe.types.js';
import { UNIQUE_CONSTRAINT_CODE, WEBHOOK_EVENT_TYPES } from './payment.constants.js';

export const WEBHOOK_PUBLISH_FAILED_MESSAGE =
  'No se pudo procesar el webhook. Stripe volverá a intentarlo.';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNIQUE_CONSTRAINT_CODE
  );
}

function isPaid(session: StripeWebhookSession): boolean {
  return session.paymentStatus === 'paid' || session.paymentStatus === 'no_payment_required';
}

@Injectable()
export class WebhookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeGateway,
    private readonly events: EventPublisher,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(WebhookService.name);
  }

  async handleWebhook(
    meta: MessageMeta,
    data: HandleWebhookPayload,
  ): Promise<HandleWebhookResult> {
    const rawBody = Buffer.from(data.rawBodyBase64, 'base64');
    const event = this.stripe.constructWebhookEvent(rawBody, data.signature);

    const processed = await this.prisma.processedStripeEvent.findUnique({ where: { id: event.id } });
    if (processed) {
      return { received: true, isDuplicate: true };
    }

    await this.processEvent(event, meta);

    try {
      await this.prisma.processedStripeEvent.create({ data: { id: event.id, type: event.type } });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { received: true, isDuplicate: true };
      }
      throw error;
    }
    return { received: true, isDuplicate: false };
  }

  private async processEvent(event: StripeWebhookEvent, meta: MessageMeta): Promise<void> {
    const session = event.session;
    if (!session) {
      return;
    }
    switch (event.type) {
      case WEBHOOK_EVENT_TYPES.SESSION_COMPLETED:
        if (isPaid(session)) {
          await this.applySucceeded(event, session, meta);
        }
        return;
      case WEBHOOK_EVENT_TYPES.ASYNC_PAYMENT_SUCCEEDED:
        await this.applySucceeded(event, session, meta);
        return;
      case WEBHOOK_EVENT_TYPES.ASYNC_PAYMENT_FAILED:
        await this.applyFailed(event, session, meta, PaymentStatus.FAILED, PaymentFailureReason.FAILED);
        return;
      case WEBHOOK_EVENT_TYPES.SESSION_EXPIRED:
        await this.applyFailed(
          event,
          session,
          meta,
          PaymentStatus.EXPIRED,
          PaymentFailureReason.EXPIRED,
        );
        return;
      default:
        return;
    }
  }

  private async applySucceeded(
    event: StripeWebhookEvent,
    session: StripeWebhookSession,
    meta: MessageMeta,
  ): Promise<void> {
    const payment = await this.findPayment(event, session);
    if (!payment) {
      return;
    }
    if (payment.status !== PaymentStatus.SUCCEEDED) {
      if (payment.status !== PaymentStatus.PENDING) {
        this.logger.warn(
          { paymentId: payment.id, status: payment.status, eventId: event.id },
          'Payment succeeded after it was closed',
        );
      }
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.SUCCEEDED },
      });
    }
    const payload: PaymentSucceededData = {
      orderId: payment.orderId,
      paymentId: payment.id,
      amount: payment.amount,
    };
    await this.publish(EVENTS.PAYMENT_SUCCEEDED, payload, event, meta);
  }

  private async applyFailed(
    event: StripeWebhookEvent,
    session: StripeWebhookSession,
    meta: MessageMeta,
    status: PaymentStatus,
    reason: PaymentFailureReason,
  ): Promise<void> {
    const payment = await this.findPayment(event, session);
    if (!payment || payment.status === PaymentStatus.SUCCEEDED) {
      return;
    }
    await this.prisma.payment.update({ where: { id: payment.id }, data: { status } });
    const payload: PaymentFailedData = {
      orderId: payment.orderId,
      paymentId: payment.id,
      reason,
    };
    await this.publish(EVENTS.PAYMENT_FAILED, payload, event, meta);
  }

  private async findPayment(
    event: StripeWebhookEvent,
    session: StripeWebhookSession,
  ): Promise<Payment | null> {
    let payment = await this.prisma.payment.findUnique({ where: { stripeSessionId: session.id } });
    if (!payment && session.orderId) {
      payment = await this.prisma.payment.findUnique({ where: { orderId: session.orderId } });
    }
    if (!payment) {
      this.logger.warn(
        { eventId: event.id, eventType: event.type, sessionId: session.id },
        'Webhook session has no matching payment',
      );
    }
    return payment;
  }

  private async publish(
    eventName: typeof EVENTS.PAYMENT_SUCCEEDED | typeof EVENTS.PAYMENT_FAILED,
    payload: PaymentSucceededData | PaymentFailedData,
    event: StripeWebhookEvent,
    meta: MessageMeta,
  ): Promise<void> {
    try {
      await this.events.publish(eventName, payload, {
        correlationId: meta.correlationId,
        eventId: event.id,
      });
    } catch (error) {
      this.logger.error(
        { eventId: event.id, eventType: event.type, err: error },
        'Failed to publish payment event',
      );
      throw createRpcError(HttpStatus.SERVICE_UNAVAILABLE, WEBHOOK_PUBLISH_FAILED_MESSAGE);
    }
  }
}

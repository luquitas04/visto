import { Injectable } from '@nestjs/common';
import {
  EVENTS,
  OrderCancelReason,
  type EventMessage,
  type PaymentFailedData,
  type PaymentSucceededData,
} from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import { LifecycleOutcome, OrderLifecycleService } from '../orders/order-lifecycle.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UNIQUE_CONSTRAINT_CODE } from './events.constants.js';

type PaymentEventName = typeof EVENTS.PAYMENT_SUCCEEDED | typeof EVENTS.PAYMENT_FAILED;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNIQUE_CONSTRAINT_CODE
  );
}

@Injectable()
export class PaymentEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(PaymentEventsService.name);
  }

  handlePaymentSucceeded(event: EventMessage<PaymentSucceededData>): Promise<void> {
    return this.process(EVENTS.PAYMENT_SUCCEEDED, event, event.data.orderId, () =>
      this.lifecycle.markPaid(event.data.orderId, event.correlationId),
    );
  }

  handlePaymentFailed(event: EventMessage<PaymentFailedData>): Promise<void> {
    return this.process(EVENTS.PAYMENT_FAILED, event, event.data.orderId, () =>
      this.lifecycle.cancel(
        event.data.orderId,
        OrderCancelReason.PAYMENT_FAILED,
        event.correlationId,
      ),
    );
  }

  private async process(
    eventName: PaymentEventName,
    event: EventMessage<unknown>,
    orderId: string,
    apply: () => Promise<LifecycleOutcome>,
  ): Promise<void> {
    const { eventId, correlationId } = event;
    const existing = await this.prisma.processedEvent.findUnique({
      where: { eventId },
      select: { eventId: true },
    });
    if (existing) {
      this.logger.debug({ eventId, eventName, orderId }, 'Event already processed; skipping');
      return;
    }
    let outcome: LifecycleOutcome;
    try {
      outcome = await apply();
    } catch (error) {
      this.logger.error(
        { err: error, eventId, eventName, orderId, correlationId },
        'Failed to apply payment event; it will be reconciled by the expiration job',
      );
      throw error;
    }
    if (outcome === LifecycleOutcome.NOT_FOUND) {
      this.logger.warn({ eventId, eventName, orderId, correlationId }, 'Order not found for event');
    }
    await this.recordProcessed(eventId, eventName);
  }

  private async recordProcessed(eventId: string, eventName: PaymentEventName): Promise<void> {
    try {
      await this.prisma.processedEvent.create({ data: { eventId, eventName } });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      this.logger.debug({ eventId, eventName }, 'Event recorded concurrently');
    }
  }
}

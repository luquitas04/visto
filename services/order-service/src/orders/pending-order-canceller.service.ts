import { Injectable } from '@nestjs/common';
import {
  ExpireCheckoutSessionOutcome,
  OrderCancelReason,
  type MessageMeta,
} from '@visto/contracts';
import { PaymentClient } from '../clients/payment-client.service.js';
import { LifecycleOutcome, OrderLifecycleService } from './order-lifecycle.service.js';

export const ALREADY_PAID = 'ALREADY_PAID';

export type PendingCancelResult = typeof ALREADY_PAID | LifecycleOutcome;

@Injectable()
export class PendingOrderCanceller {
  constructor(
    private readonly payment: PaymentClient,
    private readonly lifecycle: OrderLifecycleService,
  ) {}

  async cancelPending(
    orderId: string,
    reason: OrderCancelReason,
    meta: MessageMeta,
  ): Promise<PendingCancelResult> {
    const { outcome } = await this.payment.expireCheckoutSession({ orderId }, meta);
    if (outcome === ExpireCheckoutSessionOutcome.ALREADY_PAID) {
      await this.lifecycle.markPaid(orderId, meta.correlationId);
      return ALREADY_PAID;
    }
    return this.lifecycle.cancel(orderId, reason, meta.correlationId);
  }
}

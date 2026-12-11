import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import {
  ExpireCheckoutSessionOutcome,
  ORDER_RULES,
  OrderCancelReason,
  type MessageMeta,
} from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import { PaymentClient } from '../clients/payment-client.service.js';
import { OrderStatus as DbOrderStatus } from '../generated/prisma/enums.js';
import { OrderLifecycleService } from '../orders/order-lifecycle.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const EXPIRATION_INTERVAL_MS = 60_000;
export const RECONCILIATION_GRACE_MS = 60_000;

export interface ExpirationSummary {
  expiredChecked: number;
  paid: number;
  cancelled: number;
  expirationFailures: number;
  settleChecked: number;
  settled: number;
  settleFailures: number;
}

@Injectable()
export class ExpirationService {
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly payment: PaymentClient,
    private readonly lifecycle: OrderLifecycleService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(ExpirationService.name);
  }

  @Interval(EXPIRATION_INTERVAL_MS)
  async handleInterval(): Promise<void> {
    try {
      await this.runOnce();
    } catch (error) {
      this.logger.error({ err: error }, 'Expiration run failed');
    }
  }

  async runOnce(now: Date = new Date()): Promise<ExpirationSummary | null> {
    if (this.isRunning) {
      this.logger.debug('Expiration run skipped: previous run still in progress');
      return null;
    }
    this.isRunning = true;
    try {
      const correlationId = randomUUID();
      const summary = this.buildEmptySummary();
      await this.expireStaleOrders(now, correlationId, summary);
      await this.reconcileUnsettled(now, correlationId, summary);
      this.logger.info({ correlationId, ...summary }, 'Expiration run finished');
      return summary;
    } finally {
      this.isRunning = false;
    }
  }

  private buildEmptySummary(): ExpirationSummary {
    return {
      expiredChecked: 0,
      paid: 0,
      cancelled: 0,
      expirationFailures: 0,
      settleChecked: 0,
      settled: 0,
      settleFailures: 0,
    };
  }

  private async expireStaleOrders(
    now: Date,
    correlationId: string,
    summary: ExpirationSummary,
  ): Promise<void> {
    const stale = await this.prisma.order.findMany({
      where: { status: DbOrderStatus.PENDING_PAYMENT, expiresAt: { lt: now } },
      orderBy: { expiresAt: 'asc' },
      take: ORDER_RULES.EXPIRATION_BATCH_SIZE,
      select: { id: true },
    });
    summary.expiredChecked = stale.length;
    const meta: MessageMeta = { correlationId };
    for (const { id } of stale) {
      try {
        const result = await this.payment.expireCheckoutSession({ orderId: id }, meta);
        if (result.outcome === ExpireCheckoutSessionOutcome.ALREADY_PAID) {
          await this.lifecycle.markPaid(id, correlationId);
          summary.paid += 1;
        } else {
          await this.lifecycle.cancel(id, OrderCancelReason.EXPIRED, correlationId);
          summary.cancelled += 1;
        }
      } catch (error) {
        summary.expirationFailures += 1;
        this.logger.error({ err: error, orderId: id, correlationId }, 'Failed to expire order');
      }
    }
  }

  private async reconcileUnsettled(
    now: Date,
    correlationId: string,
    summary: ExpirationSummary,
  ): Promise<void> {
    const olderThan = new Date(now.getTime() - RECONCILIATION_GRACE_MS);
    const ids = await this.lifecycle.findUnsettledOrderIds(
      olderThan,
      ORDER_RULES.EXPIRATION_BATCH_SIZE,
    );
    summary.settleChecked = ids.length;
    for (const id of ids) {
      try {
        await this.lifecycle.settle(id, correlationId);
        summary.settled += 1;
      } catch (error) {
        summary.settleFailures += 1;
        this.logger.error({ err: error, orderId: id, correlationId }, 'Failed to settle order');
      }
    }
  }
}

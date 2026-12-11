import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ExpireCheckoutSessionOutcome,
  PAYMENT_CURRENCY,
  STRIPE_MINOR_UNITS_PER_PESO,
  type CheckoutLineItem,
  type CheckoutSessionResult,
  type CreateCheckoutSessionPayload,
  type ExpireCheckoutSessionPayload,
  type ExpireCheckoutSessionResult,
  type MessageMeta,
} from '@visto/contracts';
import { createRpcError, requireUserId } from '@visto/nest-common';
import type Stripe from 'stripe';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { PaymentStatus } from '../generated/prisma/enums.js';
import type { Payment } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StripeGateway } from '../stripe/stripe.gateway.js';
import {
  CHECKOUT_IDEMPOTENCY_PREFIX,
  INVALID_ITEMS_MESSAGE,
  MILLISECONDS_PER_MINUTE,
  MILLISECONDS_PER_SECOND,
  MIN_SESSION_LIFETIME_MINUTES,
  ORDER_ID_PLACEHOLDER,
  PAYMENT_ALREADY_PROCESSED_MESSAGE,
  TOTAL_MISMATCH_MESSAGE,
  UNIQUE_CONSTRAINT_CODE,
} from './payment.constants.js';

function isAbsoluteHttpsUrl(value: string | null): value is string {
  if (!value) {
    return false;
  }
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNIQUE_CONSTRAINT_CODE
  );
}

@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeGateway,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async createCheckoutSession(
    meta: MessageMeta,
    data: CreateCheckoutSessionPayload,
  ): Promise<CheckoutSessionResult> {
    const userId = requireUserId(meta);
    this.assertValidItems(data);

    const existing = await this.prisma.payment.findUnique({ where: { orderId: data.orderId } });
    if (existing) {
      return this.resolveExisting(existing);
    }

    const effectiveExpiresAt = this.resolveExpiresAt(data.expiresAt);
    const session = await this.stripe.createCheckoutSession(
      this.buildSessionParams(userId, data, effectiveExpiresAt),
      `${CHECKOUT_IDEMPOTENCY_PREFIX}${data.orderId}`,
    );

    try {
      const payment = await this.prisma.payment.create({
        data: {
          orderId: data.orderId,
          userId,
          stripeSessionId: session.id,
          checkoutUrl: session.url,
          amount: data.total,
          currency: PAYMENT_CURRENCY,
          status: PaymentStatus.PENDING,
          expiresAt: effectiveExpiresAt,
        },
      });
      return this.toResult(payment);
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const concurrent = await this.prisma.payment.findUnique({ where: { orderId: data.orderId } });
      if (!concurrent) {
        throw error;
      }
      return this.resolveExisting(concurrent);
    }
  }

  async expireCheckoutSession(
    data: ExpireCheckoutSessionPayload,
  ): Promise<ExpireCheckoutSessionResult> {
    const payment = await this.prisma.payment.findUnique({ where: { orderId: data.orderId } });
    const outcome = payment
      ? await this.resolveExpireOutcome(payment)
      : ExpireCheckoutSessionOutcome.NOT_FOUND;
    return { orderId: data.orderId, outcome };
  }

  private async resolveExpireOutcome(payment: Payment): Promise<ExpireCheckoutSessionOutcome> {
    if (payment.status === PaymentStatus.SUCCEEDED) {
      return ExpireCheckoutSessionOutcome.ALREADY_PAID;
    }
    if (payment.status !== PaymentStatus.PENDING) {
      return ExpireCheckoutSessionOutcome.EXPIRED;
    }

    const session = await this.stripe.retrieveSession(payment.stripeSessionId);
    if (session.status === 'complete') {
      const isPaid =
        session.paymentStatus === 'paid' || session.paymentStatus === 'no_payment_required';
      if (isPaid) {
        await this.updateStatus(payment.id, PaymentStatus.SUCCEEDED);
        return ExpireCheckoutSessionOutcome.ALREADY_PAID;
      }
      throw createRpcError(HttpStatus.CONFLICT, PAYMENT_ALREADY_PROCESSED_MESSAGE);
    }
    if (session.status === 'open') {
      await this.stripe.expireSession(payment.stripeSessionId);
    }
    await this.updateStatus(payment.id, PaymentStatus.EXPIRED);
    return ExpireCheckoutSessionOutcome.EXPIRED;
  }

  private async updateStatus(id: string, status: PaymentStatus): Promise<void> {
    await this.prisma.payment.update({ where: { id }, data: { status } });
  }

  private resolveExisting(payment: Payment): CheckoutSessionResult {
    if (payment.status !== PaymentStatus.PENDING) {
      throw createRpcError(HttpStatus.CONFLICT, PAYMENT_ALREADY_PROCESSED_MESSAGE);
    }
    return this.toResult(payment);
  }

  private toResult(payment: Payment): CheckoutSessionResult {
    return {
      paymentId: payment.id,
      sessionId: payment.stripeSessionId,
      checkoutUrl: payment.checkoutUrl,
      expiresAt: payment.expiresAt.toISOString(),
    };
  }

  private assertValidItems(data: CreateCheckoutSessionPayload): void {
    const isValid =
      data.items.length > 0 &&
      data.items.every(
        (item) =>
          Number.isInteger(item.quantity) &&
          item.quantity >= 1 &&
          Number.isInteger(item.unitPrice) &&
          item.unitPrice >= 0,
      );
    if (!isValid) {
      throw createRpcError(HttpStatus.BAD_REQUEST, INVALID_ITEMS_MESSAGE);
    }
    const expectedTotal = data.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    if (data.total !== expectedTotal) {
      throw createRpcError(HttpStatus.BAD_REQUEST, TOTAL_MISMATCH_MESSAGE);
    }
  }

  private resolveExpiresAt(requestedExpiresAt: string): Date {
    const minimum = Date.now() + MIN_SESSION_LIFETIME_MINUTES * MILLISECONDS_PER_MINUTE;
    const requested = new Date(requestedExpiresAt).getTime();
    const effective = Number.isNaN(requested) ? minimum : Math.max(requested, minimum);
    const seconds = Math.ceil(effective / MILLISECONDS_PER_SECOND);
    return new Date(seconds * MILLISECONDS_PER_SECOND);
  }

  private buildSessionParams(
    userId: string,
    data: CreateCheckoutSessionPayload,
    expiresAt: Date,
  ): Stripe.Checkout.SessionCreateParams {
    return {
      mode: 'payment',
      line_items: data.items.map((item) => this.buildLineItem(item)),
      client_reference_id: data.orderId,
      metadata: { orderId: data.orderId, userId },
      success_url: this.buildReturnUrl('CHECKOUT_SUCCESS_URL', data.orderId),
      cancel_url: this.buildReturnUrl('CHECKOUT_CANCEL_URL', data.orderId),
      expires_at: Math.floor(expiresAt.getTime() / MILLISECONDS_PER_SECOND),
    };
  }

  private buildLineItem(item: CheckoutLineItem): Stripe.Checkout.SessionCreateParams.LineItem {
    return {
      quantity: item.quantity,
      price_data: {
        currency: PAYMENT_CURRENCY,
        unit_amount: item.unitPrice * STRIPE_MINOR_UNITS_PER_PESO,
        product_data: {
          name: item.name,
          ...(isAbsoluteHttpsUrl(item.imageUrl) ? { images: [item.imageUrl] } : {}),
        },
      },
    };
  }

  private buildReturnUrl(key: 'CHECKOUT_SUCCESS_URL' | 'CHECKOUT_CANCEL_URL', orderId: string): string {
    return this.config.get(key, { infer: true }).replaceAll(ORDER_ID_PLACEHOLDER, orderId);
  }
}

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRpcError } from '@visto/nest-common';
import { PinoLogger } from 'nestjs-pino';
import type Stripe from 'stripe';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { STRIPE_CLIENT } from './stripe.constants.js';
import type {
  StripeCreatedSession,
  StripePaymentStatus,
  StripeSessionSnapshot,
  StripeSessionStatus,
  StripeWebhookEvent,
  StripeWebhookSession,
} from './stripe.types.js';

export const STRIPE_UNAVAILABLE_MESSAGE =
  'El servicio de pagos no está disponible. Intentá de nuevo en unos minutos.';
export const INVALID_SIGNATURE_MESSAGE = 'Firma del webhook inválida.';

const SESSION_EVENT_PREFIX = 'checkout.session.';
const SESSION_STATUSES: readonly string[] = ['open', 'complete', 'expired'];
const PAYMENT_STATUSES: readonly string[] = ['paid', 'unpaid', 'no_payment_required'];

function toSessionStatus(value: unknown): StripeSessionStatus | null {
  return typeof value === 'string' && SESSION_STATUSES.includes(value)
    ? (value as StripeSessionStatus)
    : null;
}

function toPaymentStatus(value: unknown): StripePaymentStatus | null {
  return typeof value === 'string' && PAYMENT_STATUSES.includes(value)
    ? (value as StripePaymentStatus)
    : null;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function toWebhookSession(object: unknown): StripeWebhookSession | null {
  if (typeof object !== 'object' || object === null) {
    return null;
  }
  const session = object as Record<string, unknown>;
  const id = readString(session.id);
  if (!id) {
    return null;
  }
  const metadata = session.metadata as Record<string, unknown> | null | undefined;
  return {
    id,
    paymentStatus: toPaymentStatus(session.payment_status),
    orderId: readString(metadata?.orderId) ?? readString(session.client_reference_id),
  };
}

@Injectable()
export class StripeGateway {
  constructor(
    @Inject(STRIPE_CLIENT) private readonly client: Stripe,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(StripeGateway.name);
  }

  async createCheckoutSession(
    params: Stripe.Checkout.SessionCreateParams,
    idempotencyKey: string,
  ): Promise<StripeCreatedSession> {
    const session = await this.call('createCheckoutSession', () =>
      this.client.checkout.sessions.create(params, { idempotencyKey }),
    );
    if (!session.url) {
      this.logger.error({ sessionId: session.id }, 'Stripe session has no checkout url');
      throw createRpcError(HttpStatus.SERVICE_UNAVAILABLE, STRIPE_UNAVAILABLE_MESSAGE);
    }
    return { id: session.id, url: session.url };
  }

  async retrieveSession(sessionId: string): Promise<StripeSessionSnapshot> {
    const session = await this.call('retrieveSession', () =>
      this.client.checkout.sessions.retrieve(sessionId),
    );
    return {
      id: session.id,
      status: toSessionStatus(session.status),
      paymentStatus: toPaymentStatus(session.payment_status),
    };
  }

  async expireSession(sessionId: string): Promise<void> {
    await this.call('expireSession', () => this.client.checkout.sessions.expire(sessionId));
  }

  constructWebhookEvent(rawBody: Buffer, signature: string): StripeWebhookEvent {
    const secret = this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    let event: Stripe.Event;
    try {
      event = this.client.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
      throw createRpcError(HttpStatus.BAD_REQUEST, INVALID_SIGNATURE_MESSAGE);
    }
    return {
      id: event.id,
      type: event.type,
      session: event.type.startsWith(SESSION_EVENT_PREFIX)
        ? toWebhookSession(event.data.object)
        : null,
    };
  }

  private async call<T>(operation: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      const cause = error as { type?: unknown; code?: unknown; message?: unknown };
      this.logger.error(
        { operation, stripeType: cause.type, stripeCode: cause.code, reason: cause.message },
        'Stripe request failed',
      );
      throw createRpcError(HttpStatus.SERVICE_UNAVAILABLE, STRIPE_UNAVAILABLE_MESSAGE);
    }
  }
}

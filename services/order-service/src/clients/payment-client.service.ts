import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientProxy } from '@nestjs/microservices';
import {
  PAYMENT_PATTERNS,
  type CheckoutSessionResult,
  type CreateCheckoutSessionPayload,
  type ExpireCheckoutSessionPayload,
  type ExpireCheckoutSessionResult,
  type MessageMeta,
} from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { PAYMENT_CLIENT_TOKEN, PAYMENT_UNAVAILABLE_MESSAGE } from './clients.constants.js';
import { RpcClientBase } from './rpc-client.base.js';

@Injectable()
export class PaymentClient extends RpcClientBase {
  constructor(
    @Inject(PAYMENT_CLIENT_TOKEN) client: ClientProxy,
    config: ConfigService<EnvironmentVariables, true>,
    logger: PinoLogger,
  ) {
    super(
      client,
      config.get('RPC_TIMEOUT_MS', { infer: true }),
      logger,
      PAYMENT_UNAVAILABLE_MESSAGE,
      'Payment',
    );
    logger.setContext(PaymentClient.name);
  }

  createCheckoutSession(
    payload: CreateCheckoutSessionPayload,
    meta: MessageMeta,
  ): Promise<CheckoutSessionResult> {
    return this.call<CheckoutSessionResult, CreateCheckoutSessionPayload>(
      PAYMENT_PATTERNS.CREATE_CHECKOUT_SESSION,
      payload,
      meta,
    );
  }

  expireCheckoutSession(
    payload: ExpireCheckoutSessionPayload,
    meta: MessageMeta,
  ): Promise<ExpireCheckoutSessionResult> {
    return this.call<ExpireCheckoutSessionResult, ExpireCheckoutSessionPayload>(
      PAYMENT_PATTERNS.EXPIRE_CHECKOUT_SESSION,
      payload,
      meta,
    );
  }
}

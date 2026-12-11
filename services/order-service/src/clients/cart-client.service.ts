import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientProxy } from '@nestjs/microservices';
import { CART_PATTERNS, type CartView, type MessageMeta } from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { CART_CLIENT_TOKEN, CART_UNAVAILABLE_MESSAGE } from './clients.constants.js';
import { RpcClientBase } from './rpc-client.base.js';

@Injectable()
export class CartClient extends RpcClientBase {
  constructor(
    @Inject(CART_CLIENT_TOKEN) client: ClientProxy,
    config: ConfigService<EnvironmentVariables, true>,
    logger: PinoLogger,
  ) {
    super(
      client,
      config.get('RPC_TIMEOUT_MS', { infer: true }),
      logger,
      CART_UNAVAILABLE_MESSAGE,
      'Cart',
    );
    logger.setContext(CartClient.name);
  }

  getCart(meta: MessageMeta): Promise<CartView> {
    return this.call<CartView, Record<string, never>>(CART_PATTERNS.GET, {}, meta);
  }

  clearCart(meta: MessageMeta): Promise<CartView> {
    return this.call<CartView, Record<string, never>>(CART_PATTERNS.CLEAR, {}, meta);
  }
}

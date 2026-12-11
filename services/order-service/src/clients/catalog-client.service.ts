import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientProxy } from '@nestjs/microservices';
import {
  CATALOG_PATTERNS,
  type ConfirmStockPayload,
  type MessageMeta,
  type ReleaseStockPayload,
  type ReserveStockPayload,
  type StockReservationResult,
} from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { CATALOG_CLIENT_TOKEN, CATALOG_UNAVAILABLE_MESSAGE } from './clients.constants.js';
import { RpcClientBase } from './rpc-client.base.js';

@Injectable()
export class CatalogClient extends RpcClientBase {
  constructor(
    @Inject(CATALOG_CLIENT_TOKEN) client: ClientProxy,
    config: ConfigService<EnvironmentVariables, true>,
    logger: PinoLogger,
  ) {
    super(
      client,
      config.get('RPC_TIMEOUT_MS', { infer: true }),
      logger,
      CATALOG_UNAVAILABLE_MESSAGE,
      'Catalog',
    );
    logger.setContext(CatalogClient.name);
  }

  reserveStock(payload: ReserveStockPayload, meta: MessageMeta): Promise<StockReservationResult> {
    return this.call<StockReservationResult, ReserveStockPayload>(
      CATALOG_PATTERNS.RESERVE_STOCK,
      payload,
      meta,
    );
  }

  releaseStock(payload: ReleaseStockPayload, meta: MessageMeta): Promise<StockReservationResult> {
    return this.call<StockReservationResult, ReleaseStockPayload>(
      CATALOG_PATTERNS.RELEASE_STOCK,
      payload,
      meta,
    );
  }

  confirmStock(payload: ConfirmStockPayload, meta: MessageMeta): Promise<StockReservationResult> {
    return this.call<StockReservationResult, ConfirmStockPayload>(
      CATALOG_PATTERNS.CONFIRM_STOCK,
      payload,
      meta,
    );
  }
}

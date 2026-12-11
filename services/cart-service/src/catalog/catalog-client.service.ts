import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RpcException, type ClientProxy } from '@nestjs/microservices';
import {
  CATALOG_PATTERNS,
  type GetProductSummariesPayload,
  type GetVariantsPayload,
  type MessageMeta,
  type ProductSummary,
  type VariantAvailability,
} from '@visto/contracts';
import { RpcCallError, buildRpcErrorBody, createRpcError, sendRpc } from '@visto/nest-common';
import { PinoLogger } from 'nestjs-pino';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { CATALOG_CLIENT_TOKEN, CATALOG_UNAVAILABLE_MESSAGE } from './catalog.constants.js';

const SERVICE_UNAVAILABLE_STATUS = 503;

@Injectable()
export class CatalogClient {
  private readonly timeoutMs: number;

  constructor(
    @Inject(CATALOG_CLIENT_TOKEN) private readonly client: ClientProxy,
    config: ConfigService<EnvironmentVariables, true>,
    private readonly logger: PinoLogger,
  ) {
    this.timeoutMs = config.get('RPC_TIMEOUT_MS', { infer: true });
    this.logger.setContext(CatalogClient.name);
  }

  getVariants(variantIds: string[], meta: MessageMeta): Promise<VariantAvailability[]> {
    return this.call<VariantAvailability[], GetVariantsPayload>(
      CATALOG_PATTERNS.GET_VARIANTS,
      { variantIds },
      meta,
    );
  }

  getProductSummaries(productIds: string[], meta: MessageMeta): Promise<ProductSummary[]> {
    return this.call<ProductSummary[], GetProductSummariesPayload>(
      CATALOG_PATTERNS.GET_PRODUCT_SUMMARIES,
      { productIds },
      meta,
    );
  }

  private async call<TResult, TData>(
    pattern: string,
    data: TData,
    meta: MessageMeta,
  ): Promise<TResult> {
    try {
      return await sendRpc<TResult, TData>(this.client, pattern, data, meta, this.timeoutMs);
    } catch (error) {
      throw this.mapError(error, pattern, meta.correlationId);
    }
  }

  private mapError(error: unknown, pattern: string, correlationId: string): RpcException {
    if (error instanceof RpcCallError && error.kind === 'remote' && error.body) {
      return new RpcException(buildRpcErrorBody(error.body.statusCode, error.body.message));
    }
    const cause = error instanceof RpcCallError ? error.cause : error;
    this.logger.error({ err: cause, pattern, correlationId }, 'Catalog RPC call failed');
    return createRpcError(SERVICE_UNAVAILABLE_STATUS, CATALOG_UNAVAILABLE_MESSAGE);
  }
}

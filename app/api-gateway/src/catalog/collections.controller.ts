import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  CATALOG_PATTERNS,
  type CollectionDetail,
  type GetCollectionPayload,
  type MessageMeta,
  QUEUES,
} from '@visto/contracts';
import { Public } from '../common/decorators/public.decorator.js';
import { ParseSlugPipe } from '../common/parse-slug.pipe.js';
import { PublicCache } from '../common/public-cache.interceptor.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { COLLECTION_NOT_FOUND_MESSAGE } from './catalog.constants.js';
import { CollectionDetailResponse } from './dto/product.response.js';

@ApiTags('collections')
@Public()
@PublicCache()
@Controller('collections')
export class CollectionsController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get(':slug')
  @ApiOkResponse({ type: CollectionDetailResponse })
  @ApiErrorResponses(
    {
      status: HttpStatus.NOT_FOUND,
      description: 'Colección no encontrada.',
      message: COLLECTION_NOT_FOUND_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  get(
    @Param('slug', new ParseSlugPipe(COLLECTION_NOT_FOUND_MESSAGE)) slug: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<CollectionDetail> {
    return this.rpcClient.send<CollectionDetail, GetCollectionPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.GET_COLLECTION,
      { slug },
      meta,
    );
  }
}

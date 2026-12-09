import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  CATALOG_PATTERNS,
  type GetProductPayload,
  type ListProductsPayload,
  type MessageMeta,
  type Paginated,
  type ProductDetail,
  type ProductSummary,
  QUEUES,
} from '@visto/contracts';
import { Public } from '../common/decorators/public.decorator.js';
import { ParseSlugPipe } from '../common/parse-slug.pipe.js';
import { PublicCache } from '../common/public-cache.interceptor.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from './catalog.constants.js';
import { toListProductsPayload } from './catalog.mappers.js';
import { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { PaginatedProductSummaryResponse } from './dto/paginated.response.js';
import { ProductDetailResponse } from './dto/product.response.js';

@ApiTags('products')
@Public()
@PublicCache()
@Controller('products')
export class ProductsController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get()
  @ApiOkResponse({ type: PaginatedProductSummaryResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  list(
    @Query() query: ListProductsQueryDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<Paginated<ProductSummary>> {
    return this.rpcClient.send<Paginated<ProductSummary>, ListProductsPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.LIST_PRODUCTS,
      toListProductsPayload(query),
      meta,
    );
  }

  @Get(':slug')
  @ApiOkResponse({ type: ProductDetailResponse })
  @ApiErrorResponses(
    {
      status: HttpStatus.NOT_FOUND,
      description: 'Producto no encontrado.',
      message: PRODUCT_NOT_FOUND_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  get(
    @Param('slug', new ParseSlugPipe(PRODUCT_NOT_FOUND_MESSAGE)) slug: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<ProductDetail> {
    return this.rpcClient.send<ProductDetail, GetProductPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.GET_PRODUCT,
      { slug },
      meta,
    );
  }
}

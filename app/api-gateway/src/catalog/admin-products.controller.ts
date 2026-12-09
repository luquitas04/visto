import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AdminListProductsPayload,
  type AdminGetProductPayload,
  type AdminProduct,
  type AdminVariant,
  CATALOG_PATTERNS,
  type CreateProductPayload,
  type CreateVariantPayload,
  type DeleteProductPayload,
  type DeleteVariantPayload,
  type MessageMeta,
  type Paginated,
  QUEUES,
  Role,
  type UpdateProductPayload,
  type UpdateVariantPayload,
} from '@visto/contracts';
import { AtLeastOneFieldPipe } from '../common/at-least-one-field.pipe.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ParseUuidPipe } from '../common/parse-uuid.pipe.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import {
  DUPLICATE_PRODUCT_MESSAGE,
  DUPLICATE_SKU_MESSAGE,
  MAX_VARIANTS_MESSAGE,
  PRODUCT_NOT_FOUND_MESSAGE,
  VARIANT_NOT_FOUND_MESSAGE,
} from './catalog.constants.js';
import {
  toAdminListProductsPayload,
  toCreateProductPayload,
  toUpdateProductData,
  toUpdateVariantData,
  toVariantInput,
} from './catalog.mappers.js';
import { AdminListProductsQueryDto } from './dto/admin-list-products-query.dto.js';
import { AdminProductResponse, AdminVariantResponse } from './dto/admin-product.response.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { PaginatedAdminProductResponse } from './dto/paginated.response.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { UpdateVariantDto } from './dto/update-variant.dto.js';
import { VariantDto } from './dto/variant.dto.js';

const PRODUCT_NOT_FOUND = {
  status: HttpStatus.NOT_FOUND,
  description: 'Producto no encontrado.',
  message: PRODUCT_NOT_FOUND_MESSAGE,
} as const;

const VARIANT_NOT_FOUND = {
  status: HttpStatus.NOT_FOUND,
  description: 'Producto o variante no encontrados.',
  message: VARIANT_NOT_FOUND_MESSAGE,
} as const;

@ApiTags('admin-products')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get()
  @ApiOkResponse({ type: PaginatedAdminProductResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  list(
    @Query() query: AdminListProductsQueryDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<Paginated<AdminProduct>> {
    return this.rpcClient.send<Paginated<AdminProduct>, AdminListProductsPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS,
      toAdminListProductsPayload(query),
      meta,
    );
  }

  @Get(':id')
  @ApiOkResponse({ type: AdminProductResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    PRODUCT_NOT_FOUND,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  get(
    @Param('id', ParseUuidPipe) id: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<AdminProduct> {
    return this.rpcClient.send<AdminProduct, AdminGetProductPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.ADMIN_GET_PRODUCT,
      { id },
      meta,
    );
  }

  @Post()
  @ApiBody({ type: CreateProductDto })
  @ApiCreatedResponse({ type: AdminProductResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    {
      status: HttpStatus.CONFLICT,
      description: 'Slug o SKU duplicado.',
      message: DUPLICATE_PRODUCT_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  create(@Body() dto: CreateProductDto, @RequestMeta() meta: MessageMeta): Promise<AdminProduct> {
    return this.rpcClient.send<AdminProduct, CreateProductPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.CREATE_PRODUCT,
      toCreateProductPayload(dto),
      meta,
    );
  }

  @Patch(':id')
  @ApiBody({ type: UpdateProductDto })
  @ApiOkResponse({ type: AdminProductResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    PRODUCT_NOT_FOUND,
    {
      status: HttpStatus.CONFLICT,
      description: 'Slug duplicado.',
      message: DUPLICATE_PRODUCT_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  update(
    @Param('id', ParseUuidPipe) id: string,
    @Body(new AtLeastOneFieldPipe()) dto: UpdateProductDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<AdminProduct> {
    return this.rpcClient.send<AdminProduct, UpdateProductPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.UPDATE_PRODUCT,
      { id, data: toUpdateProductData(dto) },
      meta,
    );
  }

  @Delete(':id')
  @ApiOkResponse({
    type: AdminProductResponse,
    description: 'Baja lógica: el producto queda inactivo.',
  })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    PRODUCT_NOT_FOUND,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  remove(
    @Param('id', ParseUuidPipe) id: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<AdminProduct> {
    return this.rpcClient.send<AdminProduct, DeleteProductPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.DELETE_PRODUCT,
      { id },
      meta,
    );
  }

  @Post(':id/variants')
  @ApiBody({ type: VariantDto })
  @ApiCreatedResponse({ type: AdminVariantResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    PRODUCT_NOT_FOUND,
    {
      status: HttpStatus.CONFLICT,
      description: 'SKU duplicado o máximo de variantes alcanzado.',
      message: MAX_VARIANTS_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  createVariant(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: VariantDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<AdminVariant> {
    return this.rpcClient.send<AdminVariant, CreateVariantPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.CREATE_VARIANT,
      { productId: id, data: toVariantInput(dto) },
      meta,
    );
  }

  @Patch(':id/variants/:variantId')
  @ApiBody({ type: UpdateVariantDto })
  @ApiOkResponse({ type: AdminVariantResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    VARIANT_NOT_FOUND,
    {
      status: HttpStatus.CONFLICT,
      description: 'SKU duplicado o máximo de variantes alcanzado.',
      message: DUPLICATE_SKU_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  updateVariant(
    @Param('id', ParseUuidPipe) id: string,
    @Param('variantId', ParseUuidPipe) variantId: string,
    @Body(new AtLeastOneFieldPipe()) dto: UpdateVariantDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<AdminVariant> {
    return this.rpcClient.send<AdminVariant, UpdateVariantPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.UPDATE_VARIANT,
      { productId: id, variantId, data: toUpdateVariantData(dto) },
      meta,
    );
  }

  @Delete(':id/variants/:variantId')
  @ApiOkResponse({
    type: AdminVariantResponse,
    description: 'Baja lógica: la variante queda inactiva.',
  })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    VARIANT_NOT_FOUND,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  removeVariant(
    @Param('id', ParseUuidPipe) id: string,
    @Param('variantId', ParseUuidPipe) variantId: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<AdminVariant> {
    return this.rpcClient.send<AdminVariant, DeleteVariantPayload>(
      QUEUES.CATALOG,
      CATALOG_PATTERNS.DELETE_VARIANT,
      { productId: id, variantId },
      meta,
    );
  }
}

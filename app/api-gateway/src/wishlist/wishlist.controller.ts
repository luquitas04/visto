import { Body, Controller, Delete, Get, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AddWishlistItemPayload,
  CART_PATTERNS,
  type MessageMeta,
  QUEUES,
  type RemoveWishlistItemPayload,
  Role,
  type WishlistView,
} from '@visto/contracts';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ParseUuidPipe } from '../common/parse-uuid.pipe.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { AddWishlistItemDto } from './dto/add-wishlist-item.dto.js';
import { WishlistViewResponse } from './dto/wishlist-view.response.js';

const CATALOG_UNAVAILABLE = {
  status: HttpStatus.SERVICE_UNAVAILABLE,
  description: 'El catálogo o el servicio no está disponible.',
} as const;

@ApiTags('wishlist')
@ApiBearerAuth()
@Roles(Role.CUSTOMER)
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get()
  @ApiOperation({ summary: 'Obtener la lista de favoritos' })
  @ApiOkResponse({ type: WishlistViewResponse })
  @ApiErrorResponses(
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  getWishlist(@RequestMeta() meta: MessageMeta): Promise<WishlistView> {
    return this.rpcClient.send<WishlistView, Record<string, never>>(
      QUEUES.CART,
      CART_PATTERNS.GET_WISHLIST,
      {},
      meta,
    );
  }

  @Post()
  @ApiOperation({
    summary: 'Agregar un producto a favoritos',
    description:
      'Si el producto ya está en favoritos no se produce ningún error. Responde 409 si la lista alcanza el máximo de productos.',
  })
  @ApiBody({ type: AddWishlistItemDto })
  @ApiCreatedResponse({ type: WishlistViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    { status: HttpStatus.NOT_FOUND, description: 'El producto no existe.' },
    { status: HttpStatus.CONFLICT, description: 'La lista de favoritos está llena.' },
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  addItem(
    @Body() dto: AddWishlistItemDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<WishlistView> {
    return this.rpcClient.send<WishlistView, AddWishlistItemPayload>(
      QUEUES.CART,
      CART_PATTERNS.ADD_WISHLIST_ITEM,
      { productId: dto.productId },
      meta,
    );
  }

  @Delete(':productId')
  @ApiOperation({ summary: 'Quitar un producto de favoritos' })
  @ApiOkResponse({ type: WishlistViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  removeItem(
    @Param('productId', ParseUuidPipe) productId: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<WishlistView> {
    return this.rpcClient.send<WishlistView, RemoveWishlistItemPayload>(
      QUEUES.CART,
      CART_PATTERNS.REMOVE_WISHLIST_ITEM,
      { productId },
      meta,
    );
  }
}

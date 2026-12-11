import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AddCartItemPayload,
  CART_PATTERNS,
  type CartView,
  type MessageMeta,
  QUEUES,
  type RemoveCartItemPayload,
  Role,
  type UpdateCartItemPayload,
} from '@visto/contracts';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ParseUuidPipe } from '../common/parse-uuid.pipe.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { CartViewResponse } from './dto/cart-view.response.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';

const CATALOG_UNAVAILABLE = {
  status: HttpStatus.SERVICE_UNAVAILABLE,
  description: 'El catálogo o el servicio no está disponible.',
} as const;

@ApiTags('cart')
@ApiBearerAuth()
@Roles(Role.CUSTOMER)
@Controller('cart')
export class CartController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get()
  @ApiOperation({
    summary: 'Obtener el carrito',
    description:
      'Las líneas no disponibles vienen con isPurchasable en falso y no se suman al subtotal.',
  })
  @ApiOkResponse({ type: CartViewResponse })
  @ApiErrorResponses(
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  getCart(@RequestMeta() meta: MessageMeta): Promise<CartView> {
    return this.rpcClient.send<CartView, Record<string, never>>(
      QUEUES.CART,
      CART_PATTERNS.GET,
      {},
      meta,
    );
  }

  @Post('items')
  @ApiOperation({
    summary: 'Agregar una variante al carrito',
    description:
      'Si la variante ya está en el carrito, se suman las cantidades. Responde 409 si la cantidad pedida supera el stock disponible o si el carrito alcanza el máximo de líneas.',
  })
  @ApiBody({ type: AddCartItemDto })
  @ApiCreatedResponse({ type: CartViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    { status: HttpStatus.NOT_FOUND, description: 'La variante no existe.' },
    {
      status: HttpStatus.CONFLICT,
      description: 'Stock insuficiente o carrito lleno.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  addItem(@Body() dto: AddCartItemDto, @RequestMeta() meta: MessageMeta): Promise<CartView> {
    return this.rpcClient.send<CartView, AddCartItemPayload>(
      QUEUES.CART,
      CART_PATTERNS.ADD_ITEM,
      { variantId: dto.variantId, quantity: dto.quantity },
      meta,
    );
  }

  @Patch('items/:variantId')
  @ApiOperation({
    summary: 'Cambiar la cantidad de una línea del carrito',
    description: 'Responde 409 si la cantidad pedida supera el stock disponible.',
  })
  @ApiBody({ type: UpdateCartItemDto })
  @ApiOkResponse({ type: CartViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    { status: HttpStatus.NOT_FOUND, description: 'La variante no está en el carrito.' },
    { status: HttpStatus.CONFLICT, description: 'Stock insuficiente.' },
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  updateItem(
    @Param('variantId', ParseUuidPipe) variantId: string,
    @Body() dto: UpdateCartItemDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<CartView> {
    return this.rpcClient.send<CartView, UpdateCartItemPayload>(
      QUEUES.CART,
      CART_PATTERNS.UPDATE_ITEM,
      { variantId, quantity: dto.quantity },
      meta,
    );
  }

  @Delete('items/:variantId')
  @ApiOperation({
    summary: 'Quitar una variante del carrito',
    description: 'Si la variante no está en el carrito no se produce ningún error.',
  })
  @ApiOkResponse({ type: CartViewResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  removeItem(
    @Param('variantId', ParseUuidPipe) variantId: string,
    @RequestMeta() meta: MessageMeta,
  ): Promise<CartView> {
    return this.rpcClient.send<CartView, RemoveCartItemPayload>(
      QUEUES.CART,
      CART_PATTERNS.REMOVE_ITEM,
      { variantId },
      meta,
    );
  }

  @Delete('items')
  @ApiOperation({ summary: 'Vaciar el carrito' })
  @ApiOkResponse({ type: CartViewResponse })
  @ApiErrorResponses(
    HttpStatus.UNAUTHORIZED,
    HttpStatus.FORBIDDEN,
    HttpStatus.TOO_MANY_REQUESTS,
    CATALOG_UNAVAILABLE,
  )
  clearCart(@RequestMeta() meta: MessageMeta): Promise<CartView> {
    return this.rpcClient.send<CartView, Record<string, never>>(
      QUEUES.CART,
      CART_PATTERNS.CLEAR,
      {},
      meta,
    );
  }
}

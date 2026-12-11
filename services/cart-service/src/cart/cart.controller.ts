import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CART_PATTERNS,
  type AddCartItemPayload,
  type CartView,
  type RemoveCartItemPayload,
  type RpcMessage,
  type UpdateCartItemPayload,
} from '@visto/contracts';
import { CartService } from './cart.service.js';

@Controller()
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @MessagePattern(CART_PATTERNS.GET)
  getCart(@Payload() message: RpcMessage<unknown>): Promise<CartView> {
    return this.cartService.getCart(message.meta);
  }

  @MessagePattern(CART_PATTERNS.ADD_ITEM)
  addItem(@Payload() message: RpcMessage<AddCartItemPayload>): Promise<CartView> {
    return this.cartService.addItem(message.meta, message.data);
  }

  @MessagePattern(CART_PATTERNS.UPDATE_ITEM)
  updateItem(@Payload() message: RpcMessage<UpdateCartItemPayload>): Promise<CartView> {
    return this.cartService.updateItem(message.meta, message.data);
  }

  @MessagePattern(CART_PATTERNS.REMOVE_ITEM)
  removeItem(@Payload() message: RpcMessage<RemoveCartItemPayload>): Promise<CartView> {
    return this.cartService.removeItem(message.meta, message.data);
  }

  @MessagePattern(CART_PATTERNS.CLEAR)
  clear(@Payload() message: RpcMessage<unknown>): Promise<CartView> {
    return this.cartService.clear(message.meta);
  }
}

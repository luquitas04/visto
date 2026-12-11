import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CART_PATTERNS,
  type AddWishlistItemPayload,
  type RemoveWishlistItemPayload,
  type RpcMessage,
  type WishlistView,
} from '@visto/contracts';
import { WishlistService } from './wishlist.service.js';

@Controller()
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @MessagePattern(CART_PATTERNS.GET_WISHLIST)
  get(@Payload() message: RpcMessage<unknown>): Promise<WishlistView> {
    return this.wishlistService.get(message.meta);
  }

  @MessagePattern(CART_PATTERNS.ADD_WISHLIST_ITEM)
  addItem(@Payload() message: RpcMessage<AddWishlistItemPayload>): Promise<WishlistView> {
    return this.wishlistService.addItem(message.data, message.meta);
  }

  @MessagePattern(CART_PATTERNS.REMOVE_WISHLIST_ITEM)
  removeItem(@Payload() message: RpcMessage<RemoveWishlistItemPayload>): Promise<WishlistView> {
    return this.wishlistService.removeItem(message.data, message.meta);
  }
}

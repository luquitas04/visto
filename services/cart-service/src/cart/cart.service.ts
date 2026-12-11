import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CART_RULES,
  type AddCartItemPayload,
  type CartView,
  type MessageMeta,
  type RemoveCartItemPayload,
  type UpdateCartItemPayload,
  type VariantAvailability,
} from '@visto/contracts';
import { createRpcError, requireUserId } from '@visto/nest-common';
import { CatalogClient } from '../catalog/catalog-client.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildCartView, buildEmptyCartView } from './cart-view.builder.js';
import {
  INVALID_QUANTITY_MESSAGE,
  ITEM_NOT_IN_CART_MESSAGE,
  MAX_ITEMS_REACHED_MESSAGE,
  VARIANT_NOT_AVAILABLE_MESSAGE,
  VARIANT_NOT_FOUND_MESSAGE,
  buildInsufficientStockMessage,
  buildMaxQuantityMessage,
} from './cart.constants.js';

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogClient,
  ) {}

  getCart(meta: MessageMeta): Promise<CartView> {
    const userId = requireUserId(meta);
    return this.buildView(userId, meta);
  }

  async addItem(meta: MessageMeta, data: AddCartItemPayload): Promise<CartView> {
    const userId = requireUserId(meta);
    this.assertValidQuantity(data.quantity);
    const variant = await this.getPurchasableVariant(data.variantId, meta);
    const existing = await this.prisma.cartItem.findUnique({
      where: { userId_variantId: { userId, variantId: data.variantId } },
    });

    const newQuantity = (existing?.quantity ?? 0) + data.quantity;
    this.assertQuantityAllowed(newQuantity, variant);

    if (!existing) {
      const lineCount = await this.prisma.cartItem.count({ where: { userId } });
      if (lineCount >= CART_RULES.MAX_ITEMS) {
        throw createRpcError(HttpStatus.CONFLICT, MAX_ITEMS_REACHED_MESSAGE);
      }
    }

    await this.prisma.cartItem.upsert({
      where: { userId_variantId: { userId, variantId: data.variantId } },
      create: { userId, variantId: data.variantId, quantity: newQuantity },
      update: { quantity: newQuantity },
    });
    return this.buildView(userId, meta);
  }

  async updateItem(meta: MessageMeta, data: UpdateCartItemPayload): Promise<CartView> {
    const userId = requireUserId(meta);
    this.assertValidQuantity(data.quantity);
    const existing = await this.prisma.cartItem.findUnique({
      where: { userId_variantId: { userId, variantId: data.variantId } },
    });
    if (!existing) {
      throw createRpcError(HttpStatus.NOT_FOUND, ITEM_NOT_IN_CART_MESSAGE);
    }
    const variant = await this.getPurchasableVariant(data.variantId, meta);
    this.assertQuantityAllowed(data.quantity, variant);

    const { count } = await this.prisma.cartItem.updateMany({
      where: { userId, variantId: data.variantId },
      data: { quantity: data.quantity },
    });
    if (count === 0) {
      throw createRpcError(HttpStatus.NOT_FOUND, ITEM_NOT_IN_CART_MESSAGE);
    }
    return this.buildView(userId, meta);
  }

  async removeItem(meta: MessageMeta, data: RemoveCartItemPayload): Promise<CartView> {
    const userId = requireUserId(meta);
    await this.prisma.cartItem.deleteMany({ where: { userId, variantId: data.variantId } });
    return this.buildView(userId, meta);
  }

  async clear(meta: MessageMeta): Promise<CartView> {
    const userId = requireUserId(meta);
    await this.prisma.cartItem.deleteMany({ where: { userId } });
    return buildEmptyCartView();
  }

  private async buildView(userId: string, meta: MessageMeta): Promise<CartView> {
    const lines = await this.prisma.cartItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    if (lines.length === 0) {
      return buildEmptyCartView();
    }
    const variants = await this.catalog.getVariants(
      lines.map((line) => line.variantId),
      meta,
    );
    return buildCartView(lines, variants);
  }

  private async getPurchasableVariant(
    variantId: string,
    meta: MessageMeta,
  ): Promise<VariantAvailability> {
    const [variant] = await this.catalog.getVariants([variantId], meta);
    if (!variant) {
      throw createRpcError(HttpStatus.NOT_FOUND, VARIANT_NOT_FOUND_MESSAGE);
    }
    if (!variant.isPurchasable) {
      throw createRpcError(HttpStatus.CONFLICT, VARIANT_NOT_AVAILABLE_MESSAGE);
    }
    return variant;
  }

  private assertValidQuantity(quantity: number): void {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw createRpcError(HttpStatus.BAD_REQUEST, INVALID_QUANTITY_MESSAGE);
    }
  }

  private assertQuantityAllowed(quantity: number, variant: VariantAvailability): void {
    if (quantity > variant.stock) {
      throw createRpcError(HttpStatus.CONFLICT, buildInsufficientStockMessage(variant.stock));
    }
    if (quantity > CART_RULES.MAX_QUANTITY) {
      throw createRpcError(HttpStatus.CONFLICT, buildMaxQuantityMessage(CART_RULES.MAX_QUANTITY));
    }
  }
}

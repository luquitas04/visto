import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CART_RULES,
  type AddWishlistItemPayload,
  type MessageMeta,
  type RemoveWishlistItemPayload,
  type WishlistView,
} from '@visto/contracts';
import { createRpcError, requireUserId } from '@visto/nest-common';
import { CatalogClient } from '../catalog/catalog-client.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WISHLIST_FULL_MESSAGE, WISHLIST_PRODUCT_NOT_FOUND_MESSAGE } from './wishlist.constants.js';
import { buildWishlistView } from './wishlist-view.builder.js';

@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogClient,
  ) {}

  async get(meta: MessageMeta): Promise<WishlistView> {
    return this.buildView(requireUserId(meta), meta);
  }

  async addItem(data: AddWishlistItemPayload, meta: MessageMeta): Promise<WishlistView> {
    const userId = requireUserId(meta);
    const { productId } = data;

    const existing = await this.prisma.wishlistItem.findUnique({
      where: { userId_productId: { userId, productId } },
      select: { id: true },
    });
    if (!existing) {
      await this.insert(userId, productId, meta);
    }
    return this.buildView(userId, meta);
  }

  async removeItem(data: RemoveWishlistItemPayload, meta: MessageMeta): Promise<WishlistView> {
    const userId = requireUserId(meta);
    await this.prisma.wishlistItem.deleteMany({ where: { userId, productId: data.productId } });
    return this.buildView(userId, meta);
  }

  private async insert(userId: string, productId: string, meta: MessageMeta): Promise<void> {
    const products = await this.catalog.getProductSummaries([productId], meta);
    if (!products.some((product) => product.id === productId)) {
      throw createRpcError(HttpStatus.NOT_FOUND, WISHLIST_PRODUCT_NOT_FOUND_MESSAGE);
    }
    const count = await this.prisma.wishlistItem.count({ where: { userId } });
    if (count >= CART_RULES.MAX_WISHLIST_ITEMS) {
      throw createRpcError(HttpStatus.CONFLICT, WISHLIST_FULL_MESSAGE);
    }
    await this.prisma.wishlistItem.createMany({
      data: [{ userId, productId }],
      skipDuplicates: true,
    });
  }

  private async buildView(userId: string, meta: MessageMeta): Promise<WishlistView> {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { productId: true, createdAt: true },
    });
    if (rows.length === 0) {
      return { items: [] };
    }
    const products = await this.catalog.getProductSummaries(
      rows.map((row) => row.productId),
      meta,
    );
    return buildWishlistView(rows, products);
  }
}

import { HttpStatus, Injectable } from '@nestjs/common';
import { CATALOG_RULES, type CollectionDetail, type GetCollectionPayload } from '@visto/contracts';
import { createRpcError } from '@visto/nest-common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  PRODUCT_SUMMARY_SELECT,
  VISIBLE_PRODUCT_WHERE,
  toProductSummary,
} from '../products/product.mapper.js';

export const COLLECTION_NOT_FOUND_MESSAGE = 'Colección no encontrada.';

@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async getBySlug({ slug }: GetCollectionPayload): Promise<CollectionDetail> {
    const collection = await this.prisma.collection.findUnique({
      where: { slug },
      select: {
        slug: true,
        name: true,
        description: true,
        products: {
          where: { product: VISIBLE_PRODUCT_WHERE },
          orderBy: [{ position: 'asc' }, { productId: 'asc' }],
          take: CATALOG_RULES.MAX_COLLECTION_PRODUCTS,
          select: { product: { select: PRODUCT_SUMMARY_SELECT } },
        },
      },
    });
    if (!collection) {
      throw createRpcError(HttpStatus.NOT_FOUND, COLLECTION_NOT_FOUND_MESSAGE);
    }
    return {
      slug: collection.slug,
      name: collection.name,
      description: collection.description,
      products: collection.products.map((item) => toProductSummary(item.product)),
    };
  }
}

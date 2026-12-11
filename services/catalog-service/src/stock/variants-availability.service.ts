import { HttpStatus, Injectable } from '@nestjs/common';
import { CATALOG_RULES, type GetVariantsPayload, type VariantAvailability } from '@visto/contracts';
import { createRpcError } from '@visto/nest-common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TOO_MANY_ITEMS_MESSAGE, isUuid } from './stock.constants.js';

@Injectable()
export class VariantsAvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async getVariants({ variantIds }: GetVariantsPayload): Promise<VariantAvailability[]> {
    if (variantIds.length === 0) {
      return [];
    }
    if (variantIds.length > CATALOG_RULES.MAX_ITEMS_PER_RESERVATION) {
      throw createRpcError(HttpStatus.BAD_REQUEST, TOO_MANY_ITEMS_MESSAGE);
    }
    const uniqueIds = [...new Set(variantIds)].filter(isUuid);
    if (uniqueIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.productVariant.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        productId: true,
        colorName: true,
        sku: true,
        stock: true,
        images: true,
        isActive: true,
        product: { select: { slug: true, name: true, basePrice: true, isActive: true } },
      },
    });
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const result: VariantAvailability[] = [];

    for (const id of uniqueIds) {
      const row = rowsById.get(id);
      if (!row) {
        continue;
      }
      result.push({
        variantId: row.id,
        productId: row.productId,
        productSlug: row.product.slug,
        productName: row.product.name,
        colorName: row.colorName,
        sku: row.sku,
        imageUrl: row.images[0] ?? null,
        unitPrice: row.product.basePrice,
        stock: row.stock,
        isPurchasable: row.product.isActive && row.isActive && row.stock > 0,
      });
    }
    return result;
  }
}

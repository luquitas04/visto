import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CATALOG_RULES,
  type GetProductPayload,
  type GetProductSummariesPayload,
  type ListProductsPayload,
  type Paginated,
  type ProductDetail,
  type ProductSummary,
  ProductSort,
} from '@visto/contracts';
import { createRpcError } from '@visto/nest-common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUuid } from '../stock/stock.constants.js';
import {
  PRODUCT_DETAIL_SELECT,
  PRODUCT_SUMMARY_SELECT,
  PRODUCT_SUMMARY_WITH_STATUS_SELECT,
  VISIBLE_PRODUCT_WHERE,
  toProductDetail,
  toProductSummary,
  toProductSummaryWithStatus,
} from './product.mapper.js';

export const PRODUCT_NOT_FOUND_MESSAGE = 'Producto no encontrado.';

export const TOO_MANY_PRODUCTS_MESSAGE = 'Se enviaron demasiados productos.';

export interface ProductWhereOptions {
  isPublic?: boolean;
}

export function buildProductWhere(
  payload: ListProductsPayload,
  { isPublic = true }: ProductWhereOptions = {},
): Prisma.ProductWhereInput {
  const { shape, material, frameSize, color, minPrice, maxPrice, search } = payload;
  const and: Prisma.ProductWhereInput[] = isPublic
    ? [{ variants: { some: { isActive: true } } }]
    : [];

  if (color && color.length > 0) {
    and.push({
      variants: {
        some: {
          isActive: true,
          OR: color.map((value) => ({ colorName: { equals: value, mode: 'insensitive' } })),
        },
      },
    });
  }
  if (search) {
    and.push({
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ],
    });
  }

  const where: Prisma.ProductWhereInput = isPublic ? { isActive: true, AND: and } : { AND: and };
  if (shape && shape.length > 0) {
    where.shape = { in: shape };
  }
  if (material && material.length > 0) {
    where.material = { in: material };
  }
  if (frameSize && frameSize.length > 0) {
    where.frameSize = { in: frameSize };
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    where.basePrice = {
      ...(minPrice !== undefined && { gte: minPrice }),
      ...(maxPrice !== undefined && { lte: maxPrice }),
    };
  }
  return where;
}

export function buildProductOrderBy(sort: ProductSort): Prisma.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case ProductSort.PRICE_ASC:
      return [{ basePrice: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case ProductSort.PRICE_DESC:
      return [{ basePrice: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case ProductSort.NAME_ASC:
      return [{ name: 'asc' }, { id: 'asc' }];
    case ProductSort.NEWEST:
    default:
      return [{ createdAt: 'desc' }, { id: 'asc' }];
  }
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(payload: ListProductsPayload): Promise<Paginated<ProductSummary>> {
    const { page, pageSize, sort } = payload;
    const where = buildProductWhere(payload);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: buildProductOrderBy(sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: PRODUCT_SUMMARY_SELECT,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { data: rows.map(toProductSummary), meta: { page, pageSize, total } };
  }

  async getBySlug({ slug }: GetProductPayload): Promise<ProductDetail> {
    const row = await this.prisma.product.findFirst({
      where: { ...VISIBLE_PRODUCT_WHERE, slug },
      select: PRODUCT_DETAIL_SELECT,
    });
    if (!row) {
      throw createRpcError(HttpStatus.NOT_FOUND, PRODUCT_NOT_FOUND_MESSAGE);
    }
    return toProductDetail(row);
  }

  async getSummaries({ productIds }: GetProductSummariesPayload): Promise<ProductSummary[]> {
    if (productIds.length === 0) {
      return [];
    }
    if (productIds.length > CATALOG_RULES.MAX_PRODUCT_SUMMARIES) {
      throw createRpcError(HttpStatus.BAD_REQUEST, TOO_MANY_PRODUCTS_MESSAGE);
    }
    const uniqueIds = [...new Set(productIds)].filter(isUuid);
    if (uniqueIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.product.findMany({
      where: { id: { in: uniqueIds } },
      select: PRODUCT_SUMMARY_WITH_STATUS_SELECT,
    });
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const result: ProductSummary[] = [];

    for (const id of uniqueIds) {
      const row = rowsById.get(id);
      if (row) {
        result.push(toProductSummaryWithStatus(row));
      }
    }
    return result;
  }
}

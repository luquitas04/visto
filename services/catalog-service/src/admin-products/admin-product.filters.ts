import { type AdminListProductsPayload, StockStatus } from '@visto/contracts';
import type { Prisma } from '../generated/prisma/client.js';
import { buildProductWhere } from '../products/products.service.js';

function buildStockStatusWhere(
  stockStatus: StockStatus,
  threshold: number,
): Prisma.ProductWhereInput {
  const hasStock: Prisma.ProductWhereInput = {
    variants: { some: { isActive: true, stock: { gt: 0 } } },
  };
  const hasLowVariant: Prisma.ProductWhereInput = {
    variants: { some: { isActive: true, stock: { lte: threshold } } },
  };
  switch (stockStatus) {
    case StockStatus.OUT:
      return { variants: { none: { isActive: true, stock: { gt: 0 } } } };
    case StockStatus.LOW:
      return { AND: [hasStock, hasLowVariant] };
    case StockStatus.IN_STOCK:
      return {
        variants: {
          some: { isActive: true, stock: { gt: 0 } },
          none: { isActive: true, stock: { lte: threshold } },
        },
      };
  }
}

export function buildAdminProductWhere(
  payload: AdminListProductsPayload,
  threshold: number,
): Prisma.ProductWhereInput {
  const where = buildProductWhere(payload, { isPublic: false });
  if (payload.isActive !== undefined) {
    where.isActive = payload.isActive;
  }
  if (payload.stockStatus) {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      buildStockStatusWhere(payload.stockStatus, threshold),
    ];
  }
  return where;
}

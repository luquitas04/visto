import type {
  AdminProduct,
  AdminVariant,
  FrameMaterial,
  FrameShape,
  FrameSize,
} from '@visto/contracts';
import type { Prisma } from '../generated/prisma/client.js';
import {
  getProductStockStatus,
  getTotalStock,
  getVariantStockStatus,
  isProductPurchasable,
  isVariantPurchasable,
} from '../stock/stock-status.js';

export const ADMIN_VARIANT_SELECT = {
  id: true,
  colorName: true,
  colorHex: true,
  sku: true,
  stock: true,
  images: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProductVariantSelect;

export const ADMIN_PRODUCT_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  shape: true,
  material: true,
  frameSize: true,
  lensWidth: true,
  bridgeWidth: true,
  templeLength: true,
  frameWidth: true,
  basePrice: true,
  model3dUrl: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  variants: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: ADMIN_VARIANT_SELECT,
  },
} satisfies Prisma.ProductSelect;

export type AdminProductRow = Prisma.ProductGetPayload<{ select: typeof ADMIN_PRODUCT_SELECT }>;
export type AdminVariantRow = Prisma.ProductVariantGetPayload<{
  select: typeof ADMIN_VARIANT_SELECT;
}>;

export function toAdminVariant(
  row: AdminVariantRow,
  isProductActive: boolean,
  threshold: number,
): AdminVariant {
  return {
    id: row.id,
    colorName: row.colorName,
    colorHex: row.colorHex,
    sku: row.sku,
    images: row.images,
    isPurchasable: isVariantPurchasable(isProductActive, row),
    stock: row.stock,
    stockStatus: getVariantStockStatus(row.stock, threshold),
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminProduct(row: AdminProductRow, threshold: number): AdminProduct {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    shape: row.shape as FrameShape,
    material: row.material as FrameMaterial,
    frameSize: row.frameSize as FrameSize,
    lensWidth: row.lensWidth,
    bridgeWidth: row.bridgeWidth,
    templeLength: row.templeLength,
    frameWidth: row.frameWidth,
    basePrice: row.basePrice,
    model3dUrl: row.model3dUrl,
    isActive: row.isActive,
    isPurchasable: isProductPurchasable(row.isActive, row.variants),
    stockStatus: getProductStockStatus(row.variants, threshold),
    totalStock: getTotalStock(row.variants),
    variants: row.variants.map((variant) => toAdminVariant(variant, row.isActive, threshold)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

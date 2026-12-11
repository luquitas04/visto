import type {
  ColorOption,
  FrameMaterial,
  FrameShape,
  FrameSize,
  ProductDetail,
  ProductSummary,
  PublicVariant,
} from '@visto/contracts';
import { Prisma } from '../generated/prisma/client.js';

export const VISIBLE_PRODUCT_WHERE = {
  isActive: true,
  variants: { some: { isActive: true } },
} satisfies Prisma.ProductWhereInput;

const PUBLIC_VARIANTS_SELECT = {
  where: { isActive: true },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  select: {
    id: true,
    colorName: true,
    colorHex: true,
    sku: true,
    stock: true,
    images: true,
    isActive: true,
  },
} satisfies Prisma.Product$variantsArgs;

export const PRODUCT_SUMMARY_SELECT = {
  id: true,
  slug: true,
  name: true,
  shape: true,
  material: true,
  frameSize: true,
  basePrice: true,
  variants: PUBLIC_VARIANTS_SELECT,
} satisfies Prisma.ProductSelect;

export const PRODUCT_SUMMARY_WITH_STATUS_SELECT = {
  ...PRODUCT_SUMMARY_SELECT,
  isActive: true,
} satisfies Prisma.ProductSelect;

export const PRODUCT_DETAIL_SELECT = {
  ...PRODUCT_SUMMARY_SELECT,
  description: true,
  lensWidth: true,
  bridgeWidth: true,
  templeLength: true,
  frameWidth: true,
  model3dUrl: true,
} satisfies Prisma.ProductSelect;

export type ProductSummaryRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_SUMMARY_SELECT }>;
export type ProductSummaryWithStatusRow = Prisma.ProductGetPayload<{
  select: typeof PRODUCT_SUMMARY_WITH_STATUS_SELECT;
}>;
export type ProductDetailRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_DETAIL_SELECT }>;
type VariantRow = ProductSummaryRow['variants'][number];

function getActiveVariants(row: ProductSummaryRow): VariantRow[] {
  return row.variants.filter((variant) => variant.isActive);
}

function getColors(variants: VariantRow[]): ColorOption[] {
  const seen = new Set<string>();
  const colors: ColorOption[] = [];
  for (const { colorName, colorHex } of variants) {
    const key = `${colorName}|${colorHex}`;
    if (!seen.has(key)) {
      seen.add(key);
      colors.push({ colorName, colorHex });
    }
  }
  return colors;
}

export function toPublicVariant(variant: VariantRow): PublicVariant {
  return {
    id: variant.id,
    colorName: variant.colorName,
    colorHex: variant.colorHex,
    sku: variant.sku,
    images: variant.images,
    isPurchasable: variant.stock > 0,
  };
}

export function toProductSummary(row: ProductSummaryRow): ProductSummary {
  const variants = getActiveVariants(row);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shape: row.shape as FrameShape,
    material: row.material as FrameMaterial,
    frameSize: row.frameSize as FrameSize,
    basePrice: row.basePrice,
    thumbnailUrl: variants[0]?.images[0] ?? null,
    colors: getColors(variants),
    isPurchasable: variants.some((variant) => variant.stock > 0),
  };
}

export function toProductSummaryWithStatus(row: ProductSummaryWithStatusRow): ProductSummary {
  const summary = toProductSummary(row);
  return { ...summary, isPurchasable: row.isActive && summary.isPurchasable };
}

export function toProductDetail(row: ProductDetailRow): ProductDetail {
  return {
    ...toProductSummary(row),
    description: row.description,
    lensWidth: row.lensWidth,
    bridgeWidth: row.bridgeWidth,
    templeLength: row.templeLength,
    frameWidth: row.frameWidth,
    model3dUrl: row.model3dUrl,
    variants: getActiveVariants(row).map(toPublicVariant),
  };
}

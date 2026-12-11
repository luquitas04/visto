import { StockStatus } from '@visto/contracts';

export interface StockedVariant {
  isActive: boolean;
  stock: number;
}

export function getVariantStockStatus(stock: number, threshold: number): StockStatus {
  if (stock === 0) {
    return StockStatus.OUT;
  }
  return stock <= threshold ? StockStatus.LOW : StockStatus.IN_STOCK;
}

export function getProductStockStatus(variants: StockedVariant[], threshold: number): StockStatus {
  const activeVariants = variants.filter((variant) => variant.isActive);
  if (!activeVariants.some((variant) => variant.stock > 0)) {
    return StockStatus.OUT;
  }
  return activeVariants.some((variant) => variant.stock <= threshold)
    ? StockStatus.LOW
    : StockStatus.IN_STOCK;
}

export function getTotalStock(variants: StockedVariant[]): number {
  return variants
    .filter((variant) => variant.isActive)
    .reduce((total, variant) => total + variant.stock, 0);
}

export function isVariantPurchasable(isProductActive: boolean, variant: StockedVariant): boolean {
  return isProductActive && variant.isActive && variant.stock > 0;
}

export function isProductPurchasable(
  isProductActive: boolean,
  variants: StockedVariant[],
): boolean {
  return isProductActive && variants.some((variant) => variant.isActive && variant.stock > 0);
}

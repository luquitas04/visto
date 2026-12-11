import type { CartItemView, CartView, VariantAvailability } from '@visto/contracts';

export interface CartLine {
  variantId: string;
  quantity: number;
}

export function buildEmptyCartView(): CartView {
  return { items: [], itemCount: 0, subtotal: 0, hasUnavailableItems: false };
}

export function buildCartView(lines: CartLine[], variants: VariantAvailability[]): CartView {
  const variantsById = new Map(variants.map((variant) => [variant.variantId, variant]));
  const items: CartItemView[] = [];

  for (const line of lines) {
    const variant = variantsById.get(line.variantId);
    if (!variant) {
      continue;
    }
    items.push({
      variantId: variant.variantId,
      productId: variant.productId,
      productSlug: variant.productSlug,
      productName: variant.productName,
      colorName: variant.colorName,
      sku: variant.sku,
      imageUrl: variant.imageUrl,
      quantity: line.quantity,
      unitPrice: variant.unitPrice,
      lineTotal: variant.unitPrice * line.quantity,
      availableStock: variant.stock,
      isPurchasable: variant.isPurchasable && line.quantity <= variant.stock,
    });
  }

  return {
    items,
    itemCount: items.reduce((total, item) => total + item.quantity, 0),
    subtotal: items.reduce((total, item) => total + (item.isPurchasable ? item.lineTotal : 0), 0),
    hasUnavailableItems: items.some((item) => !item.isPurchasable),
  };
}

import type { ProductSummary, WishlistItemView, WishlistView } from '@visto/contracts';

export interface WishlistRow {
  productId: string;
  createdAt: Date;
}

export function buildWishlistView(rows: WishlistRow[], products: ProductSummary[]): WishlistView {
  const productsById = new Map(products.map((product) => [product.id, product]));
  const items: WishlistItemView[] = [];
  for (const row of rows) {
    const product = productsById.get(row.productId);
    if (product) {
      items.push({ product, addedAt: row.createdAt.toISOString() });
    }
  }
  return { items };
}

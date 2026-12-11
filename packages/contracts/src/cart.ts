import { CATALOG_RULES, type ProductSummary } from './catalog';

export const CART_RULES = {
  MAX_ITEMS: CATALOG_RULES.MAX_ITEMS_PER_RESERVATION,
  MAX_QUANTITY: CATALOG_RULES.MAX_STOCK,
  MAX_WISHLIST_ITEMS: CATALOG_RULES.MAX_PRODUCT_SUMMARIES,
} as const;

export interface AddCartItemPayload {
  variantId: string;
  quantity: number;
}

export interface UpdateCartItemPayload {
  variantId: string;
  quantity: number;
}

export interface RemoveCartItemPayload {
  variantId: string;
}

export interface CartItemView {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  colorName: string;
  sku: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  availableStock: number;
  isPurchasable: boolean;
}

export interface CartView {
  items: CartItemView[];
  itemCount: number;
  subtotal: number;
  hasUnavailableItems: boolean;
}

export interface AddWishlistItemPayload {
  productId: string;
}

export interface RemoveWishlistItemPayload {
  productId: string;
}

export interface WishlistItemView {
  product: ProductSummary;
  addedAt: string;
}

export interface WishlistView {
  items: WishlistItemView[];
}

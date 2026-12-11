import type { PaginationQuery } from './pagination';

export enum FrameShape {
  ROUND = 'ROUND',
  SQUARE = 'SQUARE',
  RECTANGLE = 'RECTANGLE',
  AVIATOR = 'AVIATOR',
  CAT_EYE = 'CAT_EYE',
  OVAL = 'OVAL',
}

export enum FrameMaterial {
  ACETATE = 'ACETATE',
  METAL = 'METAL',
  TITANIUM = 'TITANIUM',
}

export enum FrameSize {
  S = 'S',
  M = 'M',
  L = 'L',
}

export enum ProductSort {
  NEWEST = 'newest',
  PRICE_ASC = 'price_asc',
  PRICE_DESC = 'price_desc',
  NAME_ASC = 'name_asc',
}

export enum StockStatus {
  IN_STOCK = 'in_stock',
  LOW = 'low',
  OUT = 'out',
}

export enum ReservationStatus {
  RESERVED = 'RESERVED',
  RELEASED = 'RELEASED',
  CONFIRMED = 'CONFIRMED',
}

export const CATALOG_RULES = {
  SLUG_PATTERN: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  SLUG_MAX_LENGTH: 140,
  NAME_MAX_LENGTH: 120,
  DESCRIPTION_MAX_LENGTH: 2000,
  COLOR_NAME_MAX_LENGTH: 40,
  COLOR_HEX_PATTERN: /^#[0-9A-Fa-f]{6}$/,
  SKU_PATTERN: /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/,
  SKU_MAX_LENGTH: 40,
  URL_MAX_LENGTH: 2048,
  MAX_IMAGES_PER_VARIANT: 10,
  MAX_VARIANTS_PER_PRODUCT: 20,
  MAX_FILTER_VALUES: 10,
  SEARCH_MAX_LENGTH: 100,
  MAX_STOCK: 100_000,
  MAX_PRICE: 100_000_000,
  MAX_ITEMS_PER_RESERVATION: 50,
  MAX_COLLECTION_PRODUCTS: 24,
  MAX_PRODUCT_SUMMARIES: 100,
  LENS_WIDTH_MM: { MIN: 30, MAX: 70 },
  BRIDGE_WIDTH_MM: { MIN: 10, MAX: 30 },
  TEMPLE_LENGTH_MM: { MIN: 110, MAX: 170 },
  FRAME_WIDTH_MM: { MIN: 100, MAX: 170 },
} as const;

export const DEFAULT_LOW_STOCK_THRESHOLD = 10;

export interface FrameMeasurements {
  lensWidth: number;
  bridgeWidth: number;
  templeLength: number;
  frameWidth: number;
}

export interface ProductFilters {
  shape?: FrameShape[];
  material?: FrameMaterial[];
  frameSize?: FrameSize[];
  color?: string[];
  minPrice?: number;
  maxPrice?: number;
  search?: string;
}

export interface ListProductsPayload extends PaginationQuery, ProductFilters {
  sort: ProductSort;
}

export interface AdminListProductsPayload extends ListProductsPayload {
  isActive?: boolean;
  stockStatus?: StockStatus;
}

export interface GetProductPayload {
  slug: string;
}

export interface AdminGetProductPayload {
  id: string;
}

export interface GetCollectionPayload {
  slug: string;
}

export interface VariantInput {
  colorName: string;
  colorHex: string;
  sku: string;
  stock: number;
  images: string[];
}

export interface ProductInput extends FrameMeasurements {
  slug?: string;
  name: string;
  description: string;
  shape: FrameShape;
  material: FrameMaterial;
  frameSize: FrameSize;
  basePrice: number;
  model3dUrl?: string | null;
  isActive?: boolean;
}

export interface CreateProductPayload extends ProductInput {
  variants: VariantInput[];
}

export type UpdateProductData = Partial<ProductInput>;

export interface UpdateProductPayload {
  id: string;
  data: UpdateProductData;
}

export interface DeleteProductPayload {
  id: string;
}

export interface CreateVariantPayload {
  productId: string;
  data: VariantInput;
}

export type UpdateVariantData = Partial<VariantInput> & { isActive?: boolean };

export interface UpdateVariantPayload {
  productId: string;
  variantId: string;
  data: UpdateVariantData;
}

export interface DeleteVariantPayload {
  productId: string;
  variantId: string;
}

export interface ColorOption {
  colorName: string;
  colorHex: string;
}

export interface ProductSummary {
  id: string;
  slug: string;
  name: string;
  shape: FrameShape;
  material: FrameMaterial;
  frameSize: FrameSize;
  basePrice: number;
  thumbnailUrl: string | null;
  colors: ColorOption[];
  isPurchasable: boolean;
}

export interface PublicVariant extends ColorOption {
  id: string;
  sku: string;
  images: string[];
  isPurchasable: boolean;
}

export interface ProductDetail extends ProductSummary, FrameMeasurements {
  description: string;
  model3dUrl: string | null;
  variants: PublicVariant[];
}

export interface AdminVariant extends PublicVariant {
  stock: number;
  stockStatus: StockStatus;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProduct extends FrameMeasurements {
  id: string;
  slug: string;
  name: string;
  description: string;
  shape: FrameShape;
  material: FrameMaterial;
  frameSize: FrameSize;
  basePrice: number;
  model3dUrl: string | null;
  isActive: boolean;
  isPurchasable: boolean;
  stockStatus: StockStatus;
  totalStock: number;
  variants: AdminVariant[];
  createdAt: string;
  updatedAt: string;
}

export interface CollectionDetail {
  slug: string;
  name: string;
  description: string | null;
  products: ProductSummary[];
}

export interface GetVariantsPayload {
  variantIds: string[];
}

export interface VariantAvailability {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  colorName: string;
  sku: string;
  imageUrl: string | null;
  unitPrice: number;
  stock: number;
  isPurchasable: boolean;
}

export interface GetProductSummariesPayload {
  productIds: string[];
}

export interface StockItem {
  variantId: string;
  quantity: number;
}

export interface ReserveStockPayload {
  orderId: string;
  items: StockItem[];
}

export interface ReleaseStockPayload {
  orderId: string;
}

export interface ConfirmStockPayload {
  orderId: string;
}

export interface StockReservationResult {
  orderId: string;
  status: ReservationStatus;
}

export interface StockLowReachedData {
  variantId: string;
  productId: string;
  productName: string;
  sku: string;
  stock: number;
  threshold: number;
}

export interface StockDepletedData {
  variantId: string;
  productId: string;
  productName: string;
  sku: string;
}

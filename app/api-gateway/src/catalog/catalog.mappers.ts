import type {
  AdminListProductsPayload,
  CreateProductPayload,
  ListProductsPayload,
  UpdateProductData,
  UpdateVariantData,
  VariantInput,
} from '@visto/contracts';
import type { AdminListProductsQueryDto } from './dto/admin-list-products-query.dto.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import type { UpdateVariantDto } from './dto/update-variant.dto.js';
import type { VariantDto } from './dto/variant.dto.js';

export function toListProductsPayload(query: ListProductsQueryDto): ListProductsPayload {
  return {
    page: query.page,
    pageSize: query.pageSize,
    sort: query.sort,
    shape: query.shape,
    material: query.material,
    frameSize: query.frameSize,
    color: query.color,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    search: query.search,
  };
}

export function toAdminListProductsPayload(
  query: AdminListProductsQueryDto,
): AdminListProductsPayload {
  return {
    ...toListProductsPayload(query),
    isActive: query.isActive,
    stockStatus: query.stockStatus,
  };
}

export function toVariantInput(dto: VariantDto): VariantInput {
  return {
    colorName: dto.colorName,
    colorHex: dto.colorHex,
    sku: dto.sku,
    stock: dto.stock,
    images: dto.images,
  };
}

export function toCreateProductPayload(dto: CreateProductDto): CreateProductPayload {
  return {
    slug: dto.slug,
    name: dto.name,
    description: dto.description,
    shape: dto.shape,
    material: dto.material,
    frameSize: dto.frameSize,
    lensWidth: dto.lensWidth,
    bridgeWidth: dto.bridgeWidth,
    templeLength: dto.templeLength,
    frameWidth: dto.frameWidth,
    basePrice: dto.basePrice,
    model3dUrl: dto.model3dUrl,
    isActive: dto.isActive,
    variants: dto.variants.map(toVariantInput),
  };
}

export function toUpdateProductData(dto: UpdateProductDto): UpdateProductData {
  return {
    slug: dto.slug,
    name: dto.name,
    description: dto.description,
    shape: dto.shape,
    material: dto.material,
    frameSize: dto.frameSize,
    lensWidth: dto.lensWidth,
    bridgeWidth: dto.bridgeWidth,
    templeLength: dto.templeLength,
    frameWidth: dto.frameWidth,
    basePrice: dto.basePrice,
    model3dUrl: dto.model3dUrl,
    isActive: dto.isActive,
  };
}

export function toUpdateVariantData(dto: UpdateVariantDto): UpdateVariantData {
  return {
    colorName: dto.colorName,
    colorHex: dto.colorHex,
    sku: dto.sku,
    stock: dto.stock,
    images: dto.images,
    isActive: dto.isActive,
  };
}

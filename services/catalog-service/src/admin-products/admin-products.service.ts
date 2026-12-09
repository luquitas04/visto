import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type AdminGetProductPayload,
  type AdminListProductsPayload,
  type AdminProduct,
  CATALOG_RULES,
  type CreateProductPayload,
  type DeleteProductPayload,
  type MessageMeta,
  type Paginated,
  Role,
  type UpdateProductData,
  type UpdateProductPayload,
} from '@visto/contracts';
import { createRpcError, requireRole } from '@visto/nest-common';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PRODUCT_NOT_FOUND_MESSAGE, buildProductOrderBy } from '../products/products.service.js';
import { buildAdminProductWhere } from './admin-product.filters.js';
import { ADMIN_PRODUCT_SELECT, toAdminProduct } from './admin-product.mapper.js';
import {
  PRODUCT_SLUG_TAKEN_MESSAGE,
  SKU_TAKEN_MESSAGE,
  isUniqueConstraintError,
} from './admin-products.constants.js';
import { DEFAULT_SLUG, slugify } from './slugify.js';

function pickProductFields(data: UpdateProductData): Prisma.ProductUpdateInput {
  return {
    name: data.name,
    description: data.description,
    shape: data.shape,
    material: data.material,
    frameSize: data.frameSize,
    lensWidth: data.lensWidth,
    bridgeWidth: data.bridgeWidth,
    templeLength: data.templeLength,
    frameWidth: data.frameWidth,
    basePrice: data.basePrice,
    model3dUrl: data.model3dUrl,
    isActive: data.isActive,
  };
}

function buildSlugCandidate(base: string, suffix: number): string {
  if (suffix === 1) {
    return base;
  }
  const tail = `-${suffix}`;
  return `${base.slice(0, CATALOG_RULES.SLUG_MAX_LENGTH - tail.length).replace(/-+$/g, '')}${tail}`;
}

@Injectable()
export class AdminProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async list(
    meta: MessageMeta,
    payload: AdminListProductsPayload,
  ): Promise<Paginated<AdminProduct>> {
    requireRole(meta, Role.ADMIN);
    const threshold = this.getThreshold();
    const { page, pageSize, sort } = payload;
    const where = buildAdminProductWhere(payload, threshold);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: buildProductOrderBy(sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: ADMIN_PRODUCT_SELECT,
      }),
      this.prisma.product.count({ where }),
    ]);
    return {
      data: rows.map((row) => toAdminProduct(row, threshold)),
      meta: { page, pageSize, total },
    };
  }

  async get(meta: MessageMeta, { id }: AdminGetProductPayload): Promise<AdminProduct> {
    requireRole(meta, Role.ADMIN);
    const row = await this.prisma.product.findUnique({
      where: { id },
      select: ADMIN_PRODUCT_SELECT,
    });
    if (!row) {
      throw createRpcError(HttpStatus.NOT_FOUND, PRODUCT_NOT_FOUND_MESSAGE);
    }
    return toAdminProduct(row, this.getThreshold());
  }

  async create(meta: MessageMeta, payload: CreateProductPayload): Promise<AdminProduct> {
    requireRole(meta, Role.ADMIN);
    const threshold = this.getThreshold();
    const slug = await this.resolveSlug(payload);
    const createdAt = new Date();
    try {
      const row = await this.prisma.product.create({
        data: {
          slug,
          name: payload.name,
          description: payload.description,
          shape: payload.shape,
          material: payload.material,
          frameSize: payload.frameSize,
          lensWidth: payload.lensWidth,
          bridgeWidth: payload.bridgeWidth,
          templeLength: payload.templeLength,
          frameWidth: payload.frameWidth,
          basePrice: payload.basePrice,
          isActive: payload.isActive ?? true,
          model3dUrl: payload.model3dUrl ?? null,
          variants: {
            create: payload.variants.map((variant, index) => ({
              colorName: variant.colorName,
              colorHex: variant.colorHex,
              sku: variant.sku,
              stock: variant.stock,
              images: variant.images,
              isLowStockAlertSent: variant.stock <= threshold,
              createdAt: new Date(createdAt.getTime() + index),
            })),
          },
        },
        select: ADMIN_PRODUCT_SELECT,
      });
      return toAdminProduct(row, threshold);
    } catch (error) {
      throw await this.translateUniqueError(error, slug);
    }
  }

  async update(meta: MessageMeta, { id, data }: UpdateProductPayload): Promise<AdminProduct> {
    requireRole(meta, Role.ADMIN);
    const existing = await this.findExistingOrThrow(id);
    if (data.slug !== undefined && data.slug !== existing.slug) {
      await this.assertSlugAvailable(data.slug);
    }
    try {
      const row = await this.prisma.product.update({
        where: { id },
        data: { ...pickProductFields(data), slug: data.slug },
        select: ADMIN_PRODUCT_SELECT,
      });
      return toAdminProduct(row, this.getThreshold());
    } catch (error) {
      throw await this.translateUniqueError(error, data.slug, id);
    }
  }

  async remove(meta: MessageMeta, { id }: DeleteProductPayload): Promise<AdminProduct> {
    requireRole(meta, Role.ADMIN);
    await this.findExistingOrThrow(id);
    const row = await this.prisma.product.update({
      where: { id },
      data: { isActive: false },
      select: ADMIN_PRODUCT_SELECT,
    });
    return toAdminProduct(row, this.getThreshold());
  }

  private getThreshold(): number {
    return this.config.get('LOW_STOCK_THRESHOLD', { infer: true });
  }

  private async findExistingOrThrow(id: string): Promise<{ id: string; slug: string }> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true, slug: true },
    });
    if (!existing) {
      throw createRpcError(HttpStatus.NOT_FOUND, PRODUCT_NOT_FOUND_MESSAGE);
    }
    return existing;
  }

  private async isSlugTaken(slug: string, excludedId?: string): Promise<boolean> {
    const found = await this.prisma.product.findFirst({
      where: { slug, ...(excludedId && { id: { not: excludedId } }) },
      select: { id: true },
    });
    return found !== null;
  }

  private async assertSlugAvailable(slug: string): Promise<void> {
    if (await this.isSlugTaken(slug)) {
      throw createRpcError(HttpStatus.CONFLICT, PRODUCT_SLUG_TAKEN_MESSAGE);
    }
  }

  private async resolveSlug(payload: CreateProductPayload): Promise<string> {
    if (payload.slug !== undefined) {
      await this.assertSlugAvailable(payload.slug);
      return payload.slug;
    }
    const base = slugify(payload.name) || DEFAULT_SLUG;
    const taken = await this.prisma.product.findMany({
      where: { slug: { startsWith: base.slice(0, CATALOG_RULES.SLUG_MAX_LENGTH - 8) } },
      select: { slug: true },
    });
    const takenSlugs = new Set(taken.map((product) => product.slug));
    let suffix = 1;
    while (takenSlugs.has(buildSlugCandidate(base, suffix))) {
      suffix += 1;
    }
    return buildSlugCandidate(base, suffix);
  }

  private async translateUniqueError(
    error: unknown,
    slug: string | undefined,
    excludedId?: string,
  ): Promise<unknown> {
    if (!isUniqueConstraintError(error)) {
      return error;
    }
    if (slug !== undefined && (await this.isSlugTaken(slug, excludedId))) {
      return createRpcError(HttpStatus.CONFLICT, PRODUCT_SLUG_TAKEN_MESSAGE);
    }
    return createRpcError(HttpStatus.CONFLICT, SKU_TAKEN_MESSAGE);
  }
}

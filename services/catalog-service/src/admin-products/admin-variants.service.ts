import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type AdminVariant,
  CATALOG_RULES,
  type CreateVariantPayload,
  type DeleteVariantPayload,
  type MessageMeta,
  Role,
  type UpdateVariantData,
  type UpdateVariantPayload,
} from '@visto/contracts';
import { createRpcError, requireRole } from '@visto/nest-common';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../products/products.service.js';
import { StockAlertService } from '../stock/stock-alert.service.js';
import { ADMIN_VARIANT_SELECT, toAdminVariant } from './admin-product.mapper.js';
import {
  MAX_VARIANTS_MESSAGE,
  SKU_TAKEN_MESSAGE,
  VARIANT_NOT_FOUND_MESSAGE,
  isUniqueConstraintError,
} from './admin-products.constants.js';

const VARIANT_WITH_PRODUCT_SELECT = {
  ...ADMIN_VARIANT_SELECT,
  product: { select: { isActive: true } },
} satisfies Prisma.ProductVariantSelect;

function pickVariantFields(data: UpdateVariantData): Prisma.ProductVariantUpdateInput {
  return {
    colorName: data.colorName,
    colorHex: data.colorHex,
    sku: data.sku,
    stock: data.stock,
    images: data.images,
    isActive: data.isActive,
  };
}

@Injectable()
export class AdminVariantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly stockAlerts: StockAlertService,
  ) {}

  async create(
    meta: MessageMeta,
    { productId, data }: CreateVariantPayload,
  ): Promise<AdminVariant> {
    requireRole(meta, Role.ADMIN);
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { isActive: true },
    });
    if (!product) {
      throw createRpcError(HttpStatus.NOT_FOUND, PRODUCT_NOT_FOUND_MESSAGE);
    }
    await this.assertHasVariantSlot(productId);
    const threshold = this.getThreshold();
    try {
      const row = await this.prisma.productVariant.create({
        data: {
          productId,
          colorName: data.colorName,
          colorHex: data.colorHex,
          sku: data.sku,
          stock: data.stock,
          images: data.images,
          isLowStockAlertSent: data.stock <= threshold,
        },
        select: ADMIN_VARIANT_SELECT,
      });
      return toAdminVariant(row, product.isActive, threshold);
    } catch (error) {
      throw this.translateUniqueError(error);
    }
  }

  async update(
    meta: MessageMeta,
    { productId, variantId, data }: UpdateVariantPayload,
  ): Promise<AdminVariant> {
    requireRole(meta, Role.ADMIN);
    const existing = await this.findVariantOrThrow(productId, variantId);
    if (data.isActive === true && !existing.isActive) {
      await this.assertHasVariantSlot(productId);
    }
    let row;
    try {
      row = await this.prisma.productVariant.update({
        where: { id: variantId },
        data: pickVariantFields(data),
        select: ADMIN_VARIANT_SELECT,
      });
    } catch (error) {
      throw this.translateUniqueError(error);
    }
    if (data.stock !== undefined && data.stock !== existing.stock) {
      await this.stockAlerts.syncAlerts(
        [{ variantId, previousStock: existing.stock, currentStock: row.stock }],
        undefined,
        meta.correlationId,
      );
    }
    return toAdminVariant(row, existing.product.isActive, this.getThreshold());
  }

  async remove(
    meta: MessageMeta,
    { productId, variantId }: DeleteVariantPayload,
  ): Promise<AdminVariant> {
    requireRole(meta, Role.ADMIN);
    const existing = await this.findVariantOrThrow(productId, variantId);
    const row = await this.prisma.productVariant.update({
      where: { id: variantId },
      data: { isActive: false },
      select: ADMIN_VARIANT_SELECT,
    });
    return toAdminVariant(row, existing.product.isActive, this.getThreshold());
  }

  private async assertHasVariantSlot(productId: string): Promise<void> {
    const activeCount = await this.prisma.productVariant.count({
      where: { productId, isActive: true },
    });
    if (activeCount >= CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT) {
      throw createRpcError(HttpStatus.CONFLICT, MAX_VARIANTS_MESSAGE);
    }
  }

  private getThreshold(): number {
    return this.config.get('LOW_STOCK_THRESHOLD', { infer: true });
  }

  private async findVariantOrThrow(productId: string, variantId: string) {
    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      select: VARIANT_WITH_PRODUCT_SELECT,
    });
    if (!existing) {
      throw createRpcError(HttpStatus.NOT_FOUND, VARIANT_NOT_FOUND_MESSAGE);
    }
    return existing;
  }

  private translateUniqueError(error: unknown): unknown {
    return isUniqueConstraintError(error)
      ? createRpcError(HttpStatus.CONFLICT, SKU_TAKEN_MESSAGE)
      : error;
  }
}

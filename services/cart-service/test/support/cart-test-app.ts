import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { RpcException } from '@nestjs/microservices';
import {
  FrameMaterial,
  FrameShape,
  FrameSize,
  Role,
  type MessageMeta,
  type ProductSummary,
  type RpcMessage,
  type VariantAvailability,
} from '@visto/contracts';
import { createRpcError } from '@visto/nest-common';
import { randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { CartController } from '../../src/cart/cart.controller.js';
import { CartService } from '../../src/cart/cart.service.js';
import { CatalogClient } from '../../src/catalog/catalog-client.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { WishlistController } from '../../src/wishlist/wishlist.controller.js';
import { WishlistService } from '../../src/wishlist/wishlist.service.js';
import { applyMigrations, startPostgres } from './containers.js';

export class CatalogStub {
  readonly variants = new Map<string, VariantAvailability>();
  readonly products = new Map<string, ProductSummary>();
  error: RpcException | null = null;

  getVariants(variantIds: string[]): Promise<VariantAvailability[]> {
    if (this.error) {
      return Promise.reject(this.error);
    }
    return Promise.resolve(
      variantIds.flatMap((id) => {
        const variant = this.variants.get(id);
        return variant ? [variant] : [];
      }),
    );
  }

  getProductSummaries(productIds: string[]): Promise<ProductSummary[]> {
    if (this.error) {
      return Promise.reject(this.error);
    }
    return Promise.resolve(
      productIds.flatMap((id) => {
        const product = this.products.get(id);
        return product ? [product] : [];
      }),
    );
  }

  failWithUnavailable(): void {
    this.error = createRpcError(503, 'El catálogo no está disponible.');
  }

  reset(): void {
    this.error = null;
    this.variants.clear();
    this.products.clear();
  }

  addVariant(overrides: Partial<VariantAvailability> = {}): VariantAvailability {
    const variant: VariantAvailability = {
      variantId: randomUUID(),
      productId: randomUUID(),
      productSlug: 'aviator',
      productName: 'Aviator',
      colorName: 'Negro',
      sku: `SKU-${randomUUID()}`,
      imageUrl: null,
      unitPrice: 1000,
      stock: 10,
      isPurchasable: true,
      ...overrides,
    };
    this.variants.set(variant.variantId, variant);
    return variant;
  }

  addProduct(overrides: Partial<ProductSummary> = {}): ProductSummary {
    const product: ProductSummary = {
      id: randomUUID(),
      slug: `product-${randomUUID()}`,
      name: 'Aviator',
      shape: FrameShape.AVIATOR,
      material: FrameMaterial.METAL,
      frameSize: FrameSize.M,
      basePrice: 85000,
      thumbnailUrl: null,
      colors: [],
      isPurchasable: true,
      ...overrides,
    };
    this.products.set(product.id, product);
    return product;
  }
}

export interface CartTestApp {
  cart: CartController;
  wishlist: WishlistController;
  prisma: PrismaService;
  catalog: CatalogStub;
  postgres: StartedPostgreSqlContainer;
  resetData: () => Promise<void>;
  close: () => Promise<void>;
}

export function buildMeta(userId: string = randomUUID()): MessageMeta {
  return { correlationId: randomUUID(), userId, role: Role.CUSTOMER };
}

export function message<T>(meta: MessageMeta, data?: T): RpcMessage<T> {
  return { meta, data: data as T };
}

export async function createCartTestApp(): Promise<CartTestApp> {
  const postgres = await startPostgres();
  const databaseUrl = postgres.getConnectionUri();
  await applyMigrations(databaseUrl);
  const catalog = new CatalogStub();

  const moduleRef = await Test.createTestingModule({
    controllers: [CartController, WishlistController],
    providers: [
      CartService,
      WishlistService,
      PrismaService,
      { provide: ConfigService, useValue: { get: () => databaseUrl } },
      { provide: CatalogClient, useValue: catalog },
    ],
  }).compile();
  await moduleRef.init();
  const prisma = moduleRef.get(PrismaService);

  return {
    cart: moduleRef.get(CartController),
    wishlist: moduleRef.get(WishlistController),
    prisma,
    catalog,
    postgres,
    resetData: async () => {
      await prisma.$executeRawUnsafe('TRUNCATE TABLE cart_items, wishlist_items');
      catalog.reset();
    },
    close: async () => {
      await moduleRef.close();
      await postgres.stop();
    },
  };
}

export async function expectRpcError(
  promise: Promise<unknown>,
  statusCode: number,
  message?: string,
): Promise<void> {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(RpcException);
  expect((error as RpcException).getError()).toMatchObject(
    message === undefined ? { statusCode } : { statusCode, message },
  );
}

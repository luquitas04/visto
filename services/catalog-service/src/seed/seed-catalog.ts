import { Logger } from '@nestjs/common';
import { DEFAULT_LOW_STOCK_THRESHOLD } from '@visto/contracts';
import type { PrismaClient } from '../generated/prisma/client.js';
import {
  SEED_COLLECTIONS,
  SEED_PRODUCTS,
  type SeedCollectionData,
  type SeedProductData,
} from './catalog-seed.data.js';

export interface CatalogSeedDependencies {
  prisma: PrismaClient;
  lowStockThreshold?: number;
  products?: SeedProductData[];
  collections?: SeedCollectionData[];
  logger?: Pick<Logger, 'log'>;
}

export interface CatalogSeedSummary {
  productsCreated: number;
  productsSkipped: number;
  collectionsUpserted: number;
}

export async function seedCatalog({
  prisma,
  lowStockThreshold = DEFAULT_LOW_STOCK_THRESHOLD,
  products = SEED_PRODUCTS,
  collections = SEED_COLLECTIONS,
  logger = new Logger('Seed'),
}: CatalogSeedDependencies): Promise<CatalogSeedSummary> {
  const existing = await prisma.product.findMany({
    where: { slug: { in: products.map((product) => product.slug) } },
    select: { slug: true },
  });
  const existingSlugs = new Set(existing.map((product) => product.slug));
  let productsCreated = 0;

  for (const product of products) {
    if (existingSlugs.has(product.slug)) {
      continue;
    }
    const { variants, ...fields } = product;
    await prisma.product.create({
      data: {
        ...fields,
        variants: {
          create: variants.map((variant) => ({
            ...variant,
            isLowStockAlertSent: variant.stock <= lowStockThreshold,
          })),
        },
      },
    });
    productsCreated += 1;
  }

  const stored = await prisma.product.findMany({
    where: { slug: { in: products.map((product) => product.slug) } },
    select: { id: true, slug: true },
  });
  const idBySlug = new Map(stored.map((product) => [product.slug, product.id]));

  for (const collection of collections) {
    const { slug, name, description, productSlugs } = collection;
    await prisma.$transaction(async (tx) => {
      const row = await tx.collection.upsert({
        where: { slug },
        create: { slug, name, description },
        update: { name, description },
      });
      await tx.collectionProduct.deleteMany({ where: { collectionId: row.id } });
      const memberships = productSlugs.flatMap((productSlug, index) => {
        const productId = idBySlug.get(productSlug);
        return productId ? [{ collectionId: row.id, productId, position: index + 1 }] : [];
      });
      await tx.collectionProduct.createMany({ data: memberships });
    });
  }

  const summary: CatalogSeedSummary = {
    productsCreated,
    productsSkipped: products.length - productsCreated,
    collectionsUpserted: collections.length,
  };
  logger.log(
    `Catalog seed done: products created ${summary.productsCreated}, skipped ${summary.productsSkipped}; collections upserted ${summary.collectionsUpserted}`,
  );
  return summary;
}

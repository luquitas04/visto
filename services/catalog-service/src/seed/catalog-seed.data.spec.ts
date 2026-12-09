import {
  CATALOG_RULES,
  DEFAULT_LOW_STOCK_THRESHOLD,
  FrameMaterial,
  FrameShape,
  FrameSize,
} from '@visto/contracts';
import { SEED_COLLECTIONS, SEED_PRODUCTS, type SeedProductData } from './catalog-seed.data.js';

const LENS_RANGE_BY_SIZE: Record<FrameSize, [number, number]> = {
  [FrameSize.S]: [46, 49],
  [FrameSize.M]: [50, 53],
  [FrameSize.L]: [54, 57],
};

const PRICE_RANGE_BY_MATERIAL: Record<FrameMaterial, [number, number]> = {
  [FrameMaterial.ACETATE]: [90000, 180000],
  [FrameMaterial.METAL]: [110000, 210000],
  [FrameMaterial.TITANIUM]: [220000, 380000],
};

const BRAND_TERMS = ['ray-ban', 'rayban', 'oakley', 'wayfarer', 'persol', 'gucci', 'prada'];

const allVariants = SEED_PRODUCTS.flatMap((product) =>
  product.variants.map((variant) => ({ product, variant })),
);

function countBy<T>(values: T[], target: T): number {
  return values.filter((value) => value === target).length;
}

function isBetween(value: number, [min, max]: readonly [number, number]): boolean {
  return value >= min && value <= max;
}

describe('catalog seed data', () => {
  it('has exactly 20 products with unique slugs and skus', () => {
    expect(SEED_PRODUCTS).toHaveLength(20);
    expect(new Set(SEED_PRODUCTS.map((product) => product.slug)).size).toBe(20);
    const skus = allVariants.map(({ variant }) => variant.sku);
    expect(new Set(skus).size).toBe(skus.length);
  });

  it.each(SEED_PRODUCTS.map((product) => [product.slug, product] as const))(
    'validates the text, patterns and measurements of %s',
    (_slug, product: SeedProductData) => {
      expect(product.slug).toMatch(CATALOG_RULES.SLUG_PATTERN);
      expect(product.slug.length).toBeLessThanOrEqual(CATALOG_RULES.SLUG_MAX_LENGTH);
      expect(product.name.length).toBeLessThanOrEqual(CATALOG_RULES.NAME_MAX_LENGTH);
      expect(product.description.length).toBeLessThanOrEqual(CATALOG_RULES.DESCRIPTION_MAX_LENGTH);
      const sentences = product.description.split(/(?<=\.)\s+/).filter(Boolean);
      expect(sentences.length).toBeGreaterThanOrEqual(1);
      expect(sentences.length).toBeLessThanOrEqual(3);
      const text = `${product.name} ${product.description}`.toLowerCase();
      expect(BRAND_TERMS.some((term) => text.includes(term))).toBe(false);
      expect(product.model3dUrl).toBeNull();

      const lensRange = [CATALOG_RULES.LENS_WIDTH_MM.MIN, CATALOG_RULES.LENS_WIDTH_MM.MAX] as const;
      expect(isBetween(product.lensWidth, lensRange)).toBe(true);
      expect(
        isBetween(product.bridgeWidth, [
          CATALOG_RULES.BRIDGE_WIDTH_MM.MIN,
          CATALOG_RULES.BRIDGE_WIDTH_MM.MAX,
        ]),
      ).toBe(true);
      expect(
        isBetween(product.templeLength, [
          CATALOG_RULES.TEMPLE_LENGTH_MM.MIN,
          CATALOG_RULES.TEMPLE_LENGTH_MM.MAX,
        ]),
      ).toBe(true);
      expect(
        isBetween(product.frameWidth, [
          CATALOG_RULES.FRAME_WIDTH_MM.MIN,
          CATALOG_RULES.FRAME_WIDTH_MM.MAX,
        ]),
      ).toBe(true);

      expect(isBetween(product.lensWidth, LENS_RANGE_BY_SIZE[product.frameSize])).toBe(true);
      expect(isBetween(product.bridgeWidth, [16, 22])).toBe(true);
      expect(isBetween(product.templeLength, [135, 150])).toBe(true);
      if (product.frameSize === FrameSize.L) {
        expect(product.templeLength).toBeGreaterThanOrEqual(146);
      } else {
        expect(product.templeLength).toBeLessThanOrEqual(145);
      }
      const extra = product.frameWidth - (2 * product.lensWidth + product.bridgeWidth);
      expect(isBetween(extra, [6, 12])).toBe(true);

      expect(Number.isInteger(product.basePrice)).toBe(true);
      expect(product.basePrice).toBeLessThanOrEqual(CATALOG_RULES.MAX_PRICE);
      expect(isBetween(product.basePrice, PRICE_RANGE_BY_MATERIAL[product.material])).toBe(true);

      expect(product.variants.length).toBeGreaterThanOrEqual(2);
      expect(product.variants.length).toBeLessThanOrEqual(4);
    },
  );

  it('validates every variant', () => {
    for (const { product, variant } of allVariants) {
      expect(variant.sku).toMatch(CATALOG_RULES.SKU_PATTERN);
      expect(variant.sku.length).toBeLessThanOrEqual(CATALOG_RULES.SKU_MAX_LENGTH);
      expect(variant.sku.startsWith('VIS-')).toBe(true);
      expect(variant.colorHex).toMatch(CATALOG_RULES.COLOR_HEX_PATTERN);
      expect(variant.colorName.length).toBeLessThanOrEqual(CATALOG_RULES.COLOR_NAME_MAX_LENGTH);
      expect(Number.isInteger(variant.stock)).toBe(true);
      expect(variant.stock).toBeGreaterThanOrEqual(0);
      expect(variant.stock).toBeLessThanOrEqual(CATALOG_RULES.MAX_STOCK);
      expect(variant.images).toHaveLength(2);
      const pattern = new RegExp(`^/images/products/${product.slug}/[a-z0-9-]+-[12]\\.jpg$`);
      for (const image of variant.images) {
        expect(image).toMatch(pattern);
      }
    }
  });

  it('uses distinct colors within a product', () => {
    for (const product of SEED_PRODUCTS) {
      const names = product.variants.map((variant) => variant.colorName);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('covers every shape, material and size at least twice', () => {
    for (const shape of Object.values(FrameShape)) {
      expect(
        countBy(
          SEED_PRODUCTS.map((product) => product.shape),
          shape,
        ),
      ).toBeGreaterThanOrEqual(2);
    }
    for (const material of Object.values(FrameMaterial)) {
      expect(
        countBy(
          SEED_PRODUCTS.map((product) => product.material),
          material,
        ),
      ).toBeGreaterThanOrEqual(2);
    }
    for (const size of Object.values(FrameSize)) {
      expect(
        countBy(
          SEED_PRODUCTS.map((product) => product.frameSize),
          size,
        ),
      ).toBeGreaterThanOrEqual(2);
    }
  });

  describe('stock spread', () => {
    it('keeps most variants between 15 and 60 units', () => {
      const healthy = allVariants.filter(
        ({ variant }) => variant.stock >= 15 && variant.stock <= 60,
      );
      expect(healthy.length).toBeGreaterThan(allVariants.length / 2);
    });

    it('has at least 3 low-stock variants', () => {
      const low = allVariants.filter(
        ({ variant }) => variant.stock >= 1 && variant.stock <= DEFAULT_LOW_STOCK_THRESHOLD,
      );
      expect(low.length).toBeGreaterThanOrEqual(3);
    });

    it('has at least 2 out-of-stock variants', () => {
      expect(
        allVariants.filter(({ variant }) => variant.stock === 0).length,
      ).toBeGreaterThanOrEqual(2);
    });

    it('has at least 1 product whose variants are all out of stock', () => {
      const soldOut = SEED_PRODUCTS.filter((product) =>
        product.variants.every((variant) => variant.stock === 0),
      );
      expect(soldOut.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('collections', () => {
    const slugs = new Set(SEED_PRODUCTS.map((product) => product.slug));
    const bySlug = new Map(SEED_COLLECTIONS.map((collection) => [collection.slug, collection]));

    it('defines destacados, novedades and titanio with valid slugs and Spanish text', () => {
      expect(SEED_COLLECTIONS.map((collection) => collection.slug)).toEqual([
        'destacados',
        'novedades',
        'titanio',
      ]);
      for (const collection of SEED_COLLECTIONS) {
        expect(collection.slug).toMatch(CATALOG_RULES.SLUG_PATTERN);
        expect(collection.name.length).toBeGreaterThan(0);
        expect(collection.description.length).toBeGreaterThan(0);
        expect(collection.productSlugs.length).toBeLessThanOrEqual(
          CATALOG_RULES.MAX_COLLECTION_PRODUCTS,
        );
        expect(new Set(collection.productSlugs).size).toBe(collection.productSlugs.length);
      }
    });

    it('only references existing product slugs', () => {
      for (const collection of SEED_COLLECTIONS) {
        for (const slug of collection.productSlugs) {
          expect(slugs.has(slug)).toBe(true);
        }
      }
    });

    it('has the expected sizes', () => {
      expect(bySlug.get('destacados')?.productSlugs).toHaveLength(8);
      expect(bySlug.get('novedades')?.productSlugs).toHaveLength(6);
    });

    it('keeps sold-out products out of destacados', () => {
      const soldOut = SEED_PRODUCTS.filter((product) =>
        product.variants.every((variant) => variant.stock === 0),
      ).map((product) => product.slug);
      for (const slug of soldOut) {
        expect(bySlug.get('destacados')?.productSlugs).not.toContain(slug);
      }
    });

    it('makes titanio contain exactly the titanium products', () => {
      const titanium = SEED_PRODUCTS.filter(
        (product) => product.material === FrameMaterial.TITANIUM,
      ).map((product) => product.slug);
      expect([...(bySlug.get('titanio')?.productSlugs ?? [])].sort()).toEqual([...titanium].sort());
    });
  });
});

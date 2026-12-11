import {
  type ProductDetailRow,
  toProductDetail,
  toProductSummary,
  toProductSummaryWithStatus,
  toPublicVariant,
} from './product.mapper.js';

type VariantRow = ProductDetailRow['variants'][number];

function buildVariant(overrides: Partial<VariantRow> = {}): VariantRow {
  return {
    id: 'variant-1',
    colorName: 'Black',
    colorHex: '#000000',
    sku: 'SKU-BLK',
    stock: 5,
    images: ['https://cdn.visto.test/black-1.jpg', 'https://cdn.visto.test/black-2.jpg'],
    isActive: true,
    ...overrides,
  };
}

function buildRow(variants: VariantRow[] = [buildVariant()]): ProductDetailRow {
  return {
    id: 'product-1',
    slug: 'aviator-classic',
    name: 'Aviator Classic',
    shape: 'AVIATOR',
    material: 'METAL',
    frameSize: 'M',
    basePrice: 85000,
    description: 'Lightweight frame.',
    lensWidth: 52,
    bridgeWidth: 18,
    templeLength: 140,
    frameWidth: 135,
    model3dUrl: null,
    variants,
  };
}

describe('product mapper', () => {
  describe('toProductSummary', () => {
    it('maps the base fields and uses the first image of the first variant as thumbnail', () => {
      const summary = toProductSummary(buildRow());

      expect(summary).toEqual({
        id: 'product-1',
        slug: 'aviator-classic',
        name: 'Aviator Classic',
        shape: 'AVIATOR',
        material: 'METAL',
        frameSize: 'M',
        basePrice: 85000,
        thumbnailUrl: 'https://cdn.visto.test/black-1.jpg',
        colors: [{ colorName: 'Black', colorHex: '#000000' }],
        isPurchasable: true,
      });
    });

    it('returns a null thumbnail when the first variant has no images', () => {
      const summary = toProductSummary(buildRow([buildVariant({ images: [] })]));
      expect(summary.thumbnailUrl).toBeNull();
    });

    it('returns a null thumbnail when there are no variants', () => {
      const summary = toProductSummary(buildRow([]));
      expect(summary.thumbnailUrl).toBeNull();
      expect(summary.colors).toEqual([]);
      expect(summary.isPurchasable).toBe(false);
    });

    it('deduplicates colors keeping the variant order', () => {
      const summary = toProductSummary(
        buildRow([
          buildVariant({ id: 'v1', colorName: 'Black', colorHex: '#000000' }),
          buildVariant({ id: 'v2', colorName: 'Tortoise', colorHex: '#8B5A2B' }),
          buildVariant({ id: 'v3', colorName: 'Black', colorHex: '#000000' }),
        ]),
      );

      expect(summary.colors).toEqual([
        { colorName: 'Black', colorHex: '#000000' },
        { colorName: 'Tortoise', colorHex: '#8B5A2B' },
      ]);
    });

    it('is purchasable when at least one active variant has stock', () => {
      const summary = toProductSummary(
        buildRow([buildVariant({ id: 'v1', stock: 0 }), buildVariant({ id: 'v2', stock: 1 })]),
      );
      expect(summary.isPurchasable).toBe(true);
    });

    it('is not purchasable when every active variant is out of stock', () => {
      const summary = toProductSummary(
        buildRow([buildVariant({ id: 'v1', stock: 0 }), buildVariant({ id: 'v2', stock: 0 })]),
      );
      expect(summary.isPurchasable).toBe(false);
    });

    it('ignores inactive variants for thumbnail, colors and purchasability', () => {
      const summary = toProductSummary(
        buildRow([
          buildVariant({
            id: 'v1',
            colorName: 'Red',
            colorHex: '#FF0000',
            stock: 9,
            images: ['https://cdn.visto.test/red.jpg'],
            isActive: false,
          }),
          buildVariant({ id: 'v2', stock: 0, images: [] }),
        ]),
      );

      expect(summary.thumbnailUrl).toBeNull();
      expect(summary.colors).toEqual([{ colorName: 'Black', colorHex: '#000000' }]);
      expect(summary.isPurchasable).toBe(false);
    });
  });

  describe('toPublicVariant', () => {
    it('exposes purchasability instead of the stock number', () => {
      const variant = toPublicVariant(buildVariant({ stock: 3 }));

      expect(variant).toEqual({
        id: 'variant-1',
        colorName: 'Black',
        colorHex: '#000000',
        sku: 'SKU-BLK',
        images: ['https://cdn.visto.test/black-1.jpg', 'https://cdn.visto.test/black-2.jpg'],
        isPurchasable: true,
      });
      expect(variant).not.toHaveProperty('stock');
    });

    it('marks a variant without stock as not purchasable', () => {
      expect(toPublicVariant(buildVariant({ stock: 0 })).isPurchasable).toBe(false);
    });
  });

  describe('toProductDetail', () => {
    it('adds description, measurements, model url and only the active variants', () => {
      const detail = toProductDetail(
        buildRow([
          buildVariant({ id: 'v1' }),
          buildVariant({ id: 'v2', sku: 'SKU-OFF', isActive: false }),
        ]),
      );

      expect(detail).toMatchObject({
        description: 'Lightweight frame.',
        lensWidth: 52,
        bridgeWidth: 18,
        templeLength: 140,
        frameWidth: 135,
        model3dUrl: null,
      });
      expect(detail.variants.map((variant) => variant.id)).toEqual(['v1']);
    });
  });

  describe('toProductSummaryWithStatus', () => {
    it('equals the public summary when the product is active', () => {
      const row = buildRow();

      expect(toProductSummaryWithStatus({ ...row, isActive: true })).toEqual(toProductSummary(row));
    });

    it('is not purchasable when the product is inactive even with stock', () => {
      const summary = toProductSummaryWithStatus({ ...buildRow(), isActive: false });

      expect(summary.isPurchasable).toBe(false);
      expect(summary.thumbnailUrl).toBe('https://cdn.visto.test/black-1.jpg');
    });

    it('is not purchasable when the active product has no stock', () => {
      const row = { ...buildRow([buildVariant({ stock: 0 })]), isActive: true };

      expect(toProductSummaryWithStatus(row).isPurchasable).toBe(false);
    });

    it('handles a product without active variants', () => {
      const row = { ...buildRow([buildVariant({ isActive: false })]), isActive: true };

      expect(toProductSummaryWithStatus(row)).toMatchObject({
        thumbnailUrl: null,
        colors: [],
        isPurchasable: false,
      });
    });
  });
});

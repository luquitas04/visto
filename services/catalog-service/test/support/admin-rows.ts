import type {
  AdminProductRow,
  AdminVariantRow,
} from '../../src/admin-products/admin-product.mapper.js';

const DATE = new Date('2026-01-01T00:00:00.000Z');

export function buildVariantRow(overrides: Partial<AdminVariantRow> = {}): AdminVariantRow {
  return {
    id: 'v1',
    colorName: 'Black',
    colorHex: '#000000',
    sku: 'AV-1',
    stock: 20,
    images: [],
    isActive: true,
    createdAt: DATE,
    updatedAt: DATE,
    ...overrides,
  };
}

export function buildProductRow(overrides: Partial<AdminProductRow> = {}): AdminProductRow {
  return {
    id: 'p1',
    slug: 'aviator',
    name: 'Aviator',
    description: 'Frame',
    shape: 'AVIATOR',
    material: 'METAL',
    frameSize: 'M',
    lensWidth: 52,
    bridgeWidth: 18,
    templeLength: 140,
    frameWidth: 135,
    basePrice: 85000,
    model3dUrl: null,
    isActive: true,
    createdAt: DATE,
    updatedAt: DATE,
    variants: [buildVariantRow()],
    ...overrides,
  };
}

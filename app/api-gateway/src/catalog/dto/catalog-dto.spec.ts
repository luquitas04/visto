import { CATALOG_RULES, FrameShape, PAGINATION, ProductSort, StockStatus } from '@visto/contracts';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { INVALID_PRICE_RANGE_MESSAGE, DUPLICATE_SKUS_MESSAGE } from '../catalog.constants.js';
import { AdminListProductsQueryDto } from './admin-list-products-query.dto.js';
import { CreateProductDto } from './create-product.dto.js';
import { ListProductsQueryDto } from './list-products-query.dto.js';
import { UpdateProductDto } from './update-product.dto.js';
import { UpdateVariantDto } from './update-variant.dto.js';
import { VariantDto } from './variant.dto.js';

async function errorMessages<T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}),
    ...(error.children ?? []).flatMap((child) => [
      ...Object.values(child.constraints ?? {}),
      ...(child.children ?? []).flatMap((grandChild) =>
        Object.values(grandChild.constraints ?? {}),
      ),
    ]),
  ]);
}

async function errorFields<T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

const validVariant = {
  colorName: ' Negro ',
  colorHex: '#1A1A1A',
  sku: 'AVC-NEG',
  stock: 10,
  images: ['/images/a.jpg', 'https://cdn.example.com/b.jpg'],
};

const validProduct = {
  name: ' Aviador ',
  description: ' Liviano ',
  shape: 'AVIATOR',
  material: 'METAL',
  frameSize: 'M',
  lensWidth: 52,
  bridgeWidth: 18,
  templeLength: 140,
  frameWidth: 135,
  basePrice: 129900,
  variants: [validVariant],
};

describe('ListProductsQueryDto', () => {
  it('applies the defaults', async () => {
    const dto = plainToInstance(ListProductsQueryDto, {});
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.page).toBe(PAGINATION.DEFAULT_PAGE);
    expect(dto.pageSize).toBe(PAGINATION.DEFAULT_PAGE_SIZE);
    expect(dto.sort).toBe(ProductSort.NEWEST);
  });

  it('parses numbers and comma-separated filters', async () => {
    const dto = plainToInstance(ListProductsQueryDto, {
      page: '2',
      pageSize: '10',
      sort: 'price_asc',
      shape: 'AVIATOR, ROUND ,',
      material: 'METAL',
      frameSize: 'S,M',
      color: 'negro, carey',
      minPrice: '100',
      maxPrice: '500',
      search: '  gafas  ',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto).toMatchObject({
      page: 2,
      pageSize: 10,
      sort: ProductSort.PRICE_ASC,
      shape: ['AVIATOR', 'ROUND'],
      material: ['METAL'],
      frameSize: ['S', 'M'],
      color: ['negro', 'carey'],
      minPrice: 100,
      maxPrice: 500,
      search: 'gafas',
    });
  });

  it('turns empty filters and a blank search into undefined', () => {
    const dto = plainToInstance(ListProductsQueryDto, { shape: '', color: ' , ', search: '   ' });
    expect(dto.shape).toBeUndefined();
    expect(dto.color).toBeUndefined();
    expect(dto.search).toBeUndefined();
  });

  it.each([
    ['page', '0'],
    ['page', '1.5'],
    ['page', 'abc'],
    ['pageSize', '0'],
    ['pageSize', String(PAGINATION.MAX_PAGE_SIZE + 1)],
    ['sort', 'random'],
    ['shape', 'SQUARE,HEXAGON'],
    ['material', 'WOOD'],
    ['frameSize', 'XL'],
    ['color', 'a'.repeat(CATALOG_RULES.COLOR_NAME_MAX_LENGTH + 1)],
    ['minPrice', '-1'],
    ['minPrice', String(CATALOG_RULES.MAX_PRICE + 1)],
    ['minPrice', '1.5'],
    ['maxPrice', '-1'],
    ['maxPrice', String(CATALOG_RULES.MAX_PRICE + 1)],
    ['search', 'a'.repeat(CATALOG_RULES.SEARCH_MAX_LENGTH + 1)],
  ])('rejects %s=%s', async (field, value) => {
    expect(await errorFields(ListProductsQueryDto, { [field]: value })).toEqual([field]);
  });

  it.each(['shape', 'material', 'frameSize', 'color'])(
    'rejects more than the maximum number of %s values',
    async (field) => {
      const tooMany = Array.from({ length: CATALOG_RULES.MAX_FILTER_VALUES + 1 }, () =>
        field === 'color' ? 'negro' : { shape: 'ROUND', material: 'METAL', frameSize: 'M' }[field],
      ).join(',');
      expect(await errorFields(ListProductsQueryDto, { [field]: tooMany })).toEqual([field]);
    },
  );

  it('accepts exactly the maximum number of filter values', async () => {
    const color = Array.from({ length: CATALOG_RULES.MAX_FILTER_VALUES }, () => 'negro').join(',');
    expect(await errorFields(ListProductsQueryDto, { color })).toEqual([]);
  });

  it('rejects minPrice greater than maxPrice with the Spanish message', async () => {
    expect(await errorMessages(ListProductsQueryDto, { minPrice: '500', maxPrice: '100' })).toEqual(
      [INVALID_PRICE_RANGE_MESSAGE],
    );
  });

  it('accepts equal prices and a single bound', async () => {
    expect(await errorFields(ListProductsQueryDto, { minPrice: '100', maxPrice: '100' })).toEqual(
      [],
    );
    expect(await errorFields(ListProductsQueryDto, { minPrice: '999' })).toEqual([]);
    expect(await errorFields(ListProductsQueryDto, { maxPrice: '0' })).toEqual([]);
  });

  it('rejects unknown properties', async () => {
    expect(await errorFields(ListProductsQueryDto, { foo: 'bar' })).toEqual(['foo']);
  });
});

describe('AdminListProductsQueryDto', () => {
  it('inherits the public rules and defaults', async () => {
    const dto = plainToInstance(AdminListProductsQueryDto, { shape: 'ROUND' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.shape).toEqual([FrameShape.ROUND]);
    expect(dto.page).toBe(PAGINATION.DEFAULT_PAGE);
    expect(await errorFields(AdminListProductsQueryDto, { minPrice: '5', maxPrice: '1' })).toEqual([
      'minPrice',
    ]);
  });

  it('converts isActive and accepts stockStatus', async () => {
    const dto = plainToInstance(AdminListProductsQueryDto, {
      isActive: 'false',
      stockStatus: 'low',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.isActive).toBe(false);
    expect(dto.stockStatus).toBe(StockStatus.LOW);
    expect(plainToInstance(AdminListProductsQueryDto, { isActive: 'true' }).isActive).toBe(true);
  });

  it.each([
    ['isActive', 'yes'],
    ['isActive', '1'],
    ['isActive', ''],
    ['stockStatus', 'LOW'],
    ['stockStatus', 'empty'],
  ])('rejects %s=%s', async (field, value) => {
    expect(await errorFields(AdminListProductsQueryDto, { [field]: value })).toEqual([field]);
  });
});

describe('VariantDto', () => {
  it('accepts a valid variant and trims the color name', async () => {
    const dto = plainToInstance(VariantDto, validVariant);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.colorName).toBe('Negro');
  });

  it.each([
    ['colorName', '   '],
    ['colorName', 'a'.repeat(CATALOG_RULES.COLOR_NAME_MAX_LENGTH + 1)],
    ['colorHex', '#12345'],
    ['colorHex', '1A1A1A'],
    ['sku', 'avc-neg'],
    ['sku', 'A'.repeat(CATALOG_RULES.SKU_MAX_LENGTH + 1)],
    ['stock', -1],
    ['stock', CATALOG_RULES.MAX_STOCK + 1],
    ['stock', 1.5],
    ['stock', '5'],
    ['images', 'x'],
    ['images', ['relative.jpg']],
    ['images', ['http://insecure.example.com/a.jpg']],
    ['images', ['//evil.example.com/a.jpg']],
    ['images', ['/' + 'a'.repeat(CATALOG_RULES.URL_MAX_LENGTH)]],
    ['images', Array.from({ length: CATALOG_RULES.MAX_IMAGES_PER_VARIANT + 1 }, () => '/a.jpg')],
  ])('rejects %s=%j', async (field, value) => {
    expect(await errorFields(VariantDto, { ...validVariant, [field]: value })).toEqual([field]);
  });

  it('accepts an empty image list and the maximum stock', async () => {
    expect(
      await errorFields(VariantDto, {
        ...validVariant,
        images: [],
        stock: CATALOG_RULES.MAX_STOCK,
      }),
    ).toEqual([]);
  });

  it('rejects a missing field', async () => {
    expect(await errorFields(VariantDto, { ...validVariant, sku: undefined })).toEqual(['sku']);
  });
});

describe('CreateProductDto', () => {
  it('accepts a valid product, trims text and keeps optional fields optional', async () => {
    const dto = plainToInstance(CreateProductDto, validProduct);
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
    expect(dto.name).toBe('Aviador');
    expect(dto.description).toBe('Liviano');
    expect(dto.variants[0]?.colorName).toBe('Negro');
  });

  it('accepts slug, model3dUrl, null model3dUrl and isActive', async () => {
    expect(
      await errorFields(CreateProductDto, {
        ...validProduct,
        slug: 'aviador-2',
        model3dUrl: '/models/a.glb',
        isActive: false,
      }),
    ).toEqual([]);
    expect(await errorFields(CreateProductDto, { ...validProduct, model3dUrl: null })).toEqual([]);
  });

  it.each([
    ['slug', 'Aviador Clasico'],
    ['slug', 'a'.repeat(CATALOG_RULES.SLUG_MAX_LENGTH + 1)],
    ['slug', null],
    ['name', '   '],
    ['name', 'a'.repeat(CATALOG_RULES.NAME_MAX_LENGTH + 1)],
    ['description', ''],
    ['description', 'a'.repeat(CATALOG_RULES.DESCRIPTION_MAX_LENGTH + 1)],
    ['shape', 'HEXAGON'],
    ['material', 'WOOD'],
    ['frameSize', 'XL'],
    ['lensWidth', CATALOG_RULES.LENS_WIDTH_MM.MIN - 1],
    ['lensWidth', CATALOG_RULES.LENS_WIDTH_MM.MAX + 1],
    ['bridgeWidth', CATALOG_RULES.BRIDGE_WIDTH_MM.MIN - 1],
    ['bridgeWidth', CATALOG_RULES.BRIDGE_WIDTH_MM.MAX + 1],
    ['templeLength', CATALOG_RULES.TEMPLE_LENGTH_MM.MIN - 1],
    ['templeLength', CATALOG_RULES.TEMPLE_LENGTH_MM.MAX + 1],
    ['frameWidth', CATALOG_RULES.FRAME_WIDTH_MM.MIN - 1],
    ['frameWidth', CATALOG_RULES.FRAME_WIDTH_MM.MAX + 1],
    ['frameWidth', 135.5],
    ['basePrice', 0],
    ['basePrice', CATALOG_RULES.MAX_PRICE + 1],
    ['basePrice', 10.5],
    ['model3dUrl', 'ftp://x/y.glb'],
    ['isActive', 'true'],
    ['isActive', null],
  ])('rejects %s=%j', async (field, value) => {
    expect(await errorFields(CreateProductDto, { ...validProduct, [field]: value })).toEqual([
      field,
    ]);
  });

  it('rejects missing required fields', async () => {
    const incomplete = { ...validProduct, name: undefined, basePrice: undefined };
    expect(await errorFields(CreateProductDto, incomplete)).toEqual(['name', 'basePrice']);
  });

  it('rejects an empty variant list and too many variants', async () => {
    expect(await errorFields(CreateProductDto, { ...validProduct, variants: [] })).toEqual([
      'variants',
    ]);
    const variants = Array.from(
      { length: CATALOG_RULES.MAX_VARIANTS_PER_PRODUCT + 1 },
      (_, index) => ({
        ...validVariant,
        sku: `SKU-${index}`,
      }),
    );
    expect(await errorFields(CreateProductDto, { ...validProduct, variants })).toEqual([
      'variants',
    ]);
  });

  it('rejects repeated SKUs with the Spanish message', async () => {
    const variants = [validVariant, { ...validVariant, colorName: 'Azul' }];
    expect(await errorMessages(CreateProductDto, { ...validProduct, variants })).toEqual([
      DUPLICATE_SKUS_MESSAGE,
    ]);
  });

  it('validates nested variants', async () => {
    const variants = [{ ...validVariant, stock: -5 }];
    expect(await errorFields(CreateProductDto, { ...validProduct, variants })).toEqual([
      'variants',
    ]);
  });

  it('rejects unknown properties', async () => {
    expect(await errorFields(CreateProductDto, { ...validProduct, extra: 1 })).toEqual(['extra']);
  });
});

describe('UpdateProductDto', () => {
  it('accepts an empty object and a single field', async () => {
    expect(await errorFields(UpdateProductDto, {})).toEqual([]);
    expect(await errorFields(UpdateProductDto, { basePrice: 1000 })).toEqual([]);
  });

  it('trims text and accepts a null model3dUrl to clear it', async () => {
    const dto = plainToInstance(UpdateProductDto, { name: ' Nuevo ', model3dUrl: null });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.name).toBe('Nuevo');
    expect(dto.model3dUrl).toBeNull();
  });

  it.each([
    ['name', null],
    ['name', ' '],
    ['basePrice', 0],
    ['basePrice', null],
    ['shape', 'HEXAGON'],
    ['lensWidth', 1],
    ['slug', 'Bad Slug'],
    ['model3dUrl', 'http://x/y.glb'],
    ['isActive', 'false'],
  ])('rejects %s=%j', async (field, value) => {
    expect(await errorFields(UpdateProductDto, { [field]: value })).toEqual([field]);
  });

  it('does not accept variants', async () => {
    expect(await errorFields(UpdateProductDto, { variants: [] })).toEqual(['variants']);
  });
});

describe('UpdateVariantDto', () => {
  it('accepts an empty object, a single field and isActive', async () => {
    expect(await errorFields(UpdateVariantDto, {})).toEqual([]);
    expect(await errorFields(UpdateVariantDto, { stock: 0 })).toEqual([]);
    expect(await errorFields(UpdateVariantDto, { isActive: true })).toEqual([]);
  });

  it.each([
    ['stock', -1],
    ['stock', null],
    ['sku', 'lower'],
    ['colorHex', 'red'],
    ['colorName', ''],
    ['images', ['nope']],
    ['isActive', 'yes'],
    ['isActive', null],
  ])('rejects %s=%j', async (field, value) => {
    expect(await errorFields(UpdateVariantDto, { [field]: value })).toEqual([field]);
  });
});

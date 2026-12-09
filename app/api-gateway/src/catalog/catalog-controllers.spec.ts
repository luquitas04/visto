import { jest } from '@jest/globals';
import {
  CATALOG_PATTERNS,
  FrameMaterial,
  FrameShape,
  FrameSize,
  type MessageMeta,
  PAGINATION,
  ProductSort,
  QUEUES,
  Role,
  StockStatus,
} from '@visto/contracts';
import { plainToInstance } from 'class-transformer';
import type { RpcClient } from '../rpc/rpc-client.service.js';
import { AdminProductsController } from './admin-products.controller.js';
import { CollectionsController } from './collections.controller.js';
import { AdminListProductsQueryDto } from './dto/admin-list-products-query.dto.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { UpdateVariantDto } from './dto/update-variant.dto.js';
import { VariantDto } from './dto/variant.dto.js';
import { ProductsController } from './products.controller.js';

const meta: MessageMeta = { correlationId: 'corr-1', userId: 'admin-1', role: Role.ADMIN };
const productId = '4b0c5a56-7f43-4c5e-9d5b-0c6a5d1a2b3c';
const variantId = '9a8b7c6d-1111-4222-8333-444455556666';

const variantPlain = {
  colorName: 'Negro',
  colorHex: '#1A1A1A',
  sku: 'AVC-NEG',
  stock: 10,
  images: ['/a.jpg'],
};

const productPlain = {
  name: 'Aviador',
  description: 'Liviano',
  shape: 'AVIATOR',
  material: 'METAL',
  frameSize: 'M',
  lensWidth: 52,
  bridgeWidth: 18,
  templeLength: 140,
  frameWidth: 135,
  basePrice: 129900,
};

describe('catalog controllers', () => {
  const send = jest.fn<RpcClient['send']>();
  const rpcClient = { send } as unknown as RpcClient;

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ ok: true });
  });

  describe('ProductsController', () => {
    const controller = new ProductsController(rpcClient);

    it('list sends the defaults when the query is empty', async () => {
      await controller.list(plainToInstance(ListProductsQueryDto, {}), meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.LIST_PRODUCTS,
        { page: PAGINATION.DEFAULT_PAGE, pageSize: 20, sort: ProductSort.NEWEST },
        meta,
      );
    });

    it('list maps filters to the exact contract payload', async () => {
      const query = plainToInstance(ListProductsQueryDto, {
        page: '3',
        pageSize: '5',
        sort: 'price_desc',
        shape: 'AVIATOR,ROUND',
        material: 'METAL',
        frameSize: 'S,M',
        color: 'negro',
        minPrice: '10',
        maxPrice: '99',
        search: ' sol ',
      });
      await controller.list(query, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.LIST_PRODUCTS,
        {
          page: 3,
          pageSize: 5,
          sort: ProductSort.PRICE_DESC,
          shape: [FrameShape.AVIATOR, FrameShape.ROUND],
          material: [FrameMaterial.METAL],
          frameSize: [FrameSize.S, FrameSize.M],
          color: ['negro'],
          minPrice: 10,
          maxPrice: 99,
          search: 'sol',
        },
        meta,
      );
    });

    it('list does not forward extra keys of the query object', async () => {
      const query = Object.assign(plainToInstance(ListProductsQueryDto, {}), { extra: 'x' });
      await controller.list(query, meta);
      const payload = send.mock.calls[0]?.[2] as Record<string, unknown>;
      expect(payload).not.toHaveProperty('extra');
    });

    it('get sends the slug', async () => {
      await expect(controller.get('aviador', meta)).resolves.toEqual({ ok: true });
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.GET_PRODUCT,
        { slug: 'aviador' },
        meta,
      );
    });
  });

  describe('CollectionsController', () => {
    it('get sends the slug', async () => {
      await new CollectionsController(rpcClient).get('destacados', meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.GET_COLLECTION,
        { slug: 'destacados' },
        meta,
      );
    });
  });

  describe('AdminProductsController', () => {
    const controller = new AdminProductsController(rpcClient);

    it('list maps the admin filters', async () => {
      const query = plainToInstance(AdminListProductsQueryDto, {
        shape: 'ROUND',
        isActive: 'false',
        stockStatus: 'low',
      });
      await controller.list(query, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS,
        {
          page: 1,
          pageSize: 20,
          sort: ProductSort.NEWEST,
          shape: [FrameShape.ROUND],
          isActive: false,
          stockStatus: StockStatus.LOW,
        },
        meta,
      );
    });

    it('get sends the id', async () => {
      await controller.get(productId, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.ADMIN_GET_PRODUCT,
        { id: productId },
        meta,
      );
    });

    it('create maps the product and its variants', async () => {
      const dto = plainToInstance(CreateProductDto, {
        ...productPlain,
        model3dUrl: null,
        variants: [variantPlain],
      });
      await controller.create(dto, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.CREATE_PRODUCT,
        { ...productPlain, model3dUrl: null, variants: [variantPlain] },
        meta,
      );
    });

    it('update wraps the id and data and keeps a null model3dUrl', async () => {
      const dto = plainToInstance(UpdateProductDto, { name: 'Nuevo', model3dUrl: null });
      await controller.update(productId, dto, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: productId, data: { name: 'Nuevo', model3dUrl: null } },
        meta,
      );
      const data = (send.mock.calls[0]?.[2] as { data: Record<string, unknown> }).data;
      expect(Object.keys(JSON.parse(JSON.stringify(data)) as object)).toEqual([
        'name',
        'model3dUrl',
      ]);
    });

    it('remove sends the id', async () => {
      await controller.remove(productId, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.DELETE_PRODUCT,
        { id: productId },
        meta,
      );
    });

    it('createVariant sends productId and data', async () => {
      await controller.createVariant(productId, plainToInstance(VariantDto, variantPlain), meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId, data: variantPlain },
        meta,
      );
    });

    it('updateVariant sends productId, variantId and data', async () => {
      await controller.updateVariant(
        productId,
        variantId,
        plainToInstance(UpdateVariantDto, { stock: 5, isActive: true }),
        meta,
      );
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.UPDATE_VARIANT,
        { productId, variantId, data: { stock: 5, isActive: true } },
        meta,
      );
    });

    it('removeVariant sends productId and variantId', async () => {
      await controller.removeVariant(productId, variantId, meta);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.DELETE_VARIANT,
        { productId, variantId },
        meta,
      );
    });
  });
});

import { jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { HealthIndicatorService, MicroserviceHealthIndicator } from '@nestjs/terminus';
import { CATALOG_PATTERNS, QUEUES, Role } from '@visto/contracts';
import request from 'supertest';
import { setupApp } from '../src/app.setup.js';
import { RpcClient } from '../src/rpc/rpc-client.service.js';

const JWT_SECRET = 'local-dev-access-secret-change-me-0123456789';
const PRODUCT_ID = '4b0c5a56-7f43-4c5e-9d5b-0c6a5d1a2b3c';
const VARIANT_ID = '9a8b7c6d-1111-4222-8333-444455556666';
const CACHE_CONTROL = 'public, max-age=60';

const variantBody = {
  colorName: 'Negro',
  colorHex: '#1A1A1A',
  sku: 'AVC-NEG',
  stock: 10,
  images: ['/images/a.jpg'],
};

const productBody = {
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
  variants: [variantBody],
};

type ErrorBody = { statusCode: number; message: string | string[]; error: string };

function rpcError(statusCode: number, message: string, error: string): HttpException {
  return new HttpException({ statusCode, message, error }, statusCode);
}

describe('catalog endpoints', () => {
  const send = jest.fn<RpcClient['send']>();
  let app: NestExpressApplication;
  let adminToken: string;
  let customerToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';
    process.env.CORS_ORIGINS = 'http://localhost:3001';
    process.env.RABBITMQ_URL = 'amqp://visto:visto@localhost:5672';
    process.env.JWT_ACCESS_SECRET = JWT_SECRET;

    const { AppModule } = await import('../src/app.module.js');
    const indicatorService = new HealthIndicatorService();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MicroserviceHealthIndicator)
      .useValue({ pingCheck: jest.fn(() => indicatorService.check('rabbitmq').up()) })
      .overrideProvider(RpcClient)
      .useValue({ send })
      .compile();

    const jwt = new JwtService();
    const sign = (role: Role): Promise<string> =>
      jwt.signAsync(
        { sub: `${role}-1`, email: 'a@example.com', role },
        { secret: JWT_SECRET, algorithm: 'HS256', expiresIn: 60 },
      );
    adminToken = await sign(Role.ADMIN);
    customerToken = await sign(Role.CUSTOMER);

    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app, ['http://localhost:3001']);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ ok: true });
  });

  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  describe('public routes', () => {
    it('GET /products applies the defaults and sets Cache-Control', async () => {
      const response = await http().get('/products').expect(200);
      expect(response.headers['cache-control']).toBe(CACHE_CONTROL);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.LIST_PRODUCTS,
        { page: 1, pageSize: 20, sort: 'newest' },
        { correlationId: response.headers['x-correlation-id'] },
      );
    });

    it('GET /products parses comma-separated filters and numbers', async () => {
      await http()
        .get(
          '/products?shape=AVIATOR,%20ROUND,&material=METAL&frameSize=S,M&color=Negro,carey&minPrice=100&maxPrice=500&search=%20sol%20&page=2&pageSize=5&sort=price_asc',
        )
        .expect(200);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.LIST_PRODUCTS,
        {
          page: 2,
          pageSize: 5,
          sort: 'price_asc',
          shape: ['AVIATOR', 'ROUND'],
          material: ['METAL'],
          frameSize: ['S', 'M'],
          color: ['Negro', 'carey'],
          minPrice: 100,
          maxPrice: 500,
          search: 'sol',
        },
        expect.anything(),
      );
    });

    it.each([
      '/products?page=0',
      '/products?pageSize=51',
      '/products?sort=random',
      '/products?shape=HEXAGON',
      '/products?unknown=1',
      '/products?minPrice=-1',
      '/products?color=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    ])('GET %s returns 400 without Cache-Control and without calling RPC', async (url) => {
      const response = await http().get(url).expect(400);
      const body = response.body as ErrorBody;
      expect(body.error).toBe('Bad Request');
      expect(response.headers['cache-control']).toBeUndefined();
      expect(send).not.toHaveBeenCalled();
    });

    it('GET /products rejects minPrice greater than maxPrice', async () => {
      const response = await http().get('/products?minPrice=500&maxPrice=100').expect(400);
      expect((response.body as ErrorBody).message).toEqual([
        'El precio mínimo no puede ser mayor que el máximo.',
      ]);
      expect(send).not.toHaveBeenCalled();
    });

    it('GET /products/:slug returns the product with Cache-Control', async () => {
      const response = await http().get('/products/aviador-clasico').expect(200);
      expect(response.headers['cache-control']).toBe(CACHE_CONTROL);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.GET_PRODUCT,
        { slug: 'aviador-clasico' },
        expect.anything(),
      );
    });

    it('GET /products/:slug with an invalid slug is 404 without RPC or Cache-Control', async () => {
      const response = await http().get('/products/No-Existe').expect(404);
      expect(response.body).toEqual({
        statusCode: 404,
        message: 'Producto no encontrado.',
        error: 'Not Found',
      });
      expect(response.headers['cache-control']).toBeUndefined();
      await http()
        .get(`/products/${'a'.repeat(141)}`)
        .expect(404);
      expect(send).not.toHaveBeenCalled();
    });

    it('passes a service 404 through without Cache-Control', async () => {
      send.mockRejectedValueOnce(rpcError(404, 'Producto no encontrado.', 'Not Found'));
      const response = await http().get('/products/no-existe').expect(404);
      expect(response.body).toEqual({
        statusCode: 404,
        message: 'Producto no encontrado.',
        error: 'Not Found',
      });
      expect(response.headers['cache-control']).toBeUndefined();
    });

    it('GET /collections/:slug returns the collection with Cache-Control', async () => {
      const response = await http().get('/collections/destacados').expect(200);
      expect(response.headers['cache-control']).toBe(CACHE_CONTROL);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.GET_COLLECTION,
        { slug: 'destacados' },
        expect.anything(),
      );
    });

    it('GET /collections/:slug with an invalid slug is 404 without RPC', async () => {
      const response = await http().get('/collections/Bad_Slug').expect(404);
      expect((response.body as ErrorBody).message).toBe('Colección no encontrada.');
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('admin access', () => {
    it.each([
      ['get', '/admin/products'],
      ['get', `/admin/products/${PRODUCT_ID}`],
      ['post', '/admin/products'],
      ['patch', `/admin/products/${PRODUCT_ID}`],
      ['delete', `/admin/products/${PRODUCT_ID}`],
      ['post', `/admin/products/${PRODUCT_ID}/variants`],
      ['patch', `/admin/products/${PRODUCT_ID}/variants/${VARIANT_ID}`],
      ['delete', `/admin/products/${PRODUCT_ID}/variants/${VARIANT_ID}`],
    ] as const)('%s %s returns 401 without a token and 403 for a customer', async (method, url) => {
      await http()[method](url).expect(401);
      const response = await http()
        [method](url)
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(403);
      expect((response.body as ErrorBody).message).toBe('No tenés permisos para esta acción.');
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('admin routes', () => {
    const auth = (): { Authorization: string } => ({ Authorization: `Bearer ${adminToken}` });

    it('GET /admin/products maps filters and has no public Cache-Control', async () => {
      const response = await http()
        .get('/admin/products?isActive=false&stockStatus=low&shape=ROUND')
        .set(auth())
        .expect(200);
      expect(response.headers['cache-control']).toBeUndefined();
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS,
        {
          page: 1,
          pageSize: 20,
          sort: 'newest',
          shape: ['ROUND'],
          isActive: false,
          stockStatus: 'low',
        },
        expect.objectContaining({ userId: 'ADMIN-1', role: Role.ADMIN }),
      );
    });

    it.each(['/admin/products?isActive=yes', '/admin/products?stockStatus=empty'])(
      'GET %s returns 400',
      async (url) => {
        await http().get(url).set(auth()).expect(400);
        expect(send).not.toHaveBeenCalled();
      },
    );

    it('GET /admin/products/:id calls ADMIN_GET_PRODUCT', async () => {
      await http().get(`/admin/products/${PRODUCT_ID}`).set(auth()).expect(200);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.ADMIN_GET_PRODUCT,
        { id: PRODUCT_ID },
        expect.anything(),
      );
    });

    it('rejects an invalid UUID with 400 and the Spanish message', async () => {
      const response = await http().get('/admin/products/abc').set(auth()).expect(400);
      expect((response.body as ErrorBody).message).toBe('El identificador no es válido.');
      await http().delete(`/admin/products/${PRODUCT_ID}/variants/xyz`).set(auth()).expect(400);
      expect(send).not.toHaveBeenCalled();
    });

    it('POST /admin/products returns 201 and forwards the mapped payload', async () => {
      await http().post('/admin/products').set(auth()).send(productBody).expect(201);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.CREATE_PRODUCT,
        productBody,
        expect.anything(),
      );
    });

    it('POST /admin/products validates the body', async () => {
      const repeated = { ...productBody, variants: [variantBody, variantBody] };
      const response = await http().post('/admin/products').set(auth()).send(repeated).expect(400);
      expect((response.body as ErrorBody).message).toEqual(['Hay SKUs repetidos.']);
      await http()
        .post('/admin/products')
        .set(auth())
        .send({ ...productBody, variants: [] })
        .expect(400);
      await http()
        .post('/admin/products')
        .set(auth())
        .send({ ...productBody, basePrice: 0 })
        .expect(400);
      await http()
        .post('/admin/products')
        .set(auth())
        .send({ ...productBody, extra: true })
        .expect(400);
      expect(send).not.toHaveBeenCalled();
    });

    it('passes a service 409 through unchanged', async () => {
      send.mockRejectedValueOnce(rpcError(409, 'Ya existe un producto con ese slug.', 'Conflict'));
      const response = await http()
        .post('/admin/products')
        .set(auth())
        .send(productBody)
        .expect(409);
      expect(response.body).toEqual({
        statusCode: 409,
        message: 'Ya existe un producto con ese slug.',
        error: 'Conflict',
      });
      expect(response.headers['cache-control']).toBeUndefined();
    });

    it('PATCH /admin/products/:id wraps id and data, keeping null to clear the 3D model', async () => {
      await http()
        .patch(`/admin/products/${PRODUCT_ID}`)
        .set(auth())
        .send({ name: 'Nuevo', model3dUrl: null })
        .expect(200);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.UPDATE_PRODUCT,
        { id: PRODUCT_ID, data: { name: 'Nuevo', model3dUrl: null } },
        expect.anything(),
      );
    });

    it('PATCH /admin/products/:id rejects an empty body and variants', async () => {
      const response = await http()
        .patch(`/admin/products/${PRODUCT_ID}`)
        .set(auth())
        .send({})
        .expect(400);
      expect((response.body as ErrorBody).message).toBe('Enviá al menos un campo para actualizar.');
      await http()
        .patch(`/admin/products/${PRODUCT_ID}`)
        .set(auth())
        .send({ variants: [] })
        .expect(400);
      expect(send).not.toHaveBeenCalled();
    });

    it('DELETE /admin/products/:id returns 200 with the body', async () => {
      const response = await http().delete(`/admin/products/${PRODUCT_ID}`).set(auth()).expect(200);
      expect(response.body).toEqual({ ok: true });
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.DELETE_PRODUCT,
        { id: PRODUCT_ID },
        expect.anything(),
      );
    });

    it('POST /admin/products/:id/variants returns 201', async () => {
      await http()
        .post(`/admin/products/${PRODUCT_ID}/variants`)
        .set(auth())
        .send(variantBody)
        .expect(201);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.CREATE_VARIANT,
        { productId: PRODUCT_ID, data: variantBody },
        expect.anything(),
      );
    });

    it('PATCH variant forwards ids and data, and rejects an empty body', async () => {
      const url = `/admin/products/${PRODUCT_ID}/variants/${VARIANT_ID}`;
      await http().patch(url).set(auth()).send({ stock: 5 }).expect(200);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.UPDATE_VARIANT,
        { productId: PRODUCT_ID, variantId: VARIANT_ID, data: { stock: 5 } },
        expect.anything(),
      );
      await http().patch(url).set(auth()).send({}).expect(400);
      await http().patch(url).set(auth()).send({ stock: -1 }).expect(400);
    });

    it('DELETE variant forwards both ids', async () => {
      await http()
        .delete(`/admin/products/${PRODUCT_ID}/variants/${VARIANT_ID}`)
        .set(auth())
        .expect(200);
      expect(send).toHaveBeenCalledWith(
        QUEUES.CATALOG,
        CATALOG_PATTERNS.DELETE_VARIANT,
        { productId: PRODUCT_ID, variantId: VARIANT_ID },
        expect.anything(),
      );
    });
  });

  describe('swagger', () => {
    type Operation = { security?: Record<string, unknown>[]; tags?: string[] };
    type Paths = Record<string, Record<string, Operation>>;

    it('documents the catalog paths with bearer only on admin routes', async () => {
      const response = await http().get('/docs-json').expect(200);
      const paths = (response.body as { paths: Paths }).paths;
      const publicOperations = [
        paths['/products']?.get,
        paths['/products/{slug}']?.get,
        paths['/collections/{slug}']?.get,
      ];
      const adminOperations = [
        paths['/admin/products']?.get,
        paths['/admin/products']?.post,
        paths['/admin/products/{id}']?.get,
        paths['/admin/products/{id}']?.patch,
        paths['/admin/products/{id}']?.delete,
        paths['/admin/products/{id}/variants']?.post,
        paths['/admin/products/{id}/variants/{variantId}']?.patch,
        paths['/admin/products/{id}/variants/{variantId}']?.delete,
      ];
      for (const operation of publicOperations) {
        expect(operation).toBeDefined();
        expect(operation?.security).toBeUndefined();
      }
      for (const operation of adminOperations) {
        expect(operation).toBeDefined();
        expect(operation?.security).toEqual([{ bearer: [] }]);
        expect(operation?.tags).toEqual(['admin-products']);
      }
      expect(publicOperations[0]?.tags).toEqual(['products']);
      expect(publicOperations[2]?.tags).toEqual(['collections']);
    });

    it('documents the response schemas', async () => {
      const response = await http().get('/docs-json').expect(200);
      const schemas = (response.body as { components: { schemas: Record<string, unknown> } })
        .components.schemas;
      for (const name of [
        'ProductSummaryResponse',
        'ProductDetailResponse',
        'PublicVariantResponse',
        'CollectionDetailResponse',
        'AdminProductResponse',
        'AdminVariantResponse',
        'PaginatedProductSummaryResponse',
        'PaginatedAdminProductResponse',
      ]) {
        expect(schemas[name]).toBeDefined();
      }
    });
  });
});

import { jest } from '@jest/globals';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ORDER_PATTERNS, OrderStatus, PAYMENT_PATTERNS, QUEUES, Role } from '@visto/contracts';
import request from 'supertest';
import { setupApp } from '../src/app.setup.js';
import { RpcClient } from '../src/rpc/rpc-client.service.js';

const JWT_SECRET = 'local-dev-access-secret-change-me-0123456789';
const orderId = '3f1c2a4e-7b1d-4c55-9a0e-1b2c3d4e5f60';

describe('payments webhook and orders (e2e)', () => {
  const send = jest.fn<RpcClient['send']>();
  let app: NestExpressApplication;
  let adminToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';
    process.env.CORS_ORIGINS = 'http://localhost:3001';
    process.env.RABBITMQ_URL = 'amqp://visto:visto@localhost:5672';
    process.env.JWT_ACCESS_SECRET = JWT_SECRET;

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RpcClient)
      .useValue({ send })
      .compile();
    adminToken = await new JwtService().signAsync(
      { sub: 'admin-1', email: 'admin@example.com', role: Role.ADMIN },
      { secret: JWT_SECRET, algorithm: 'HS256', expiresIn: 60 },
    );
    app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
    setupApp(app, ['http://localhost:3001']);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ received: true, isDuplicate: false });
  });

  it('delivers the exact raw bytes of the webhook body without authentication', async () => {
    const payload = '{ "id" :  "evt_1",\n "type":"checkout.session.completed" }';
    const response = await request(app.getHttpServer())
      .post('/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('stripe-signature', 't=1,v1=abc')
      .send(payload)
      .expect(200);
    expect(response.body).toEqual({ received: true });
    expect(send).toHaveBeenCalledWith(
      QUEUES.PAYMENT,
      PAYMENT_PATTERNS.HANDLE_WEBHOOK,
      { rawBodyBase64: Buffer.from(payload).toString('base64'), signature: 't=1,v1=abc' },
      expect.objectContaining({ correlationId: response.headers['x-correlation-id'] as string }),
    );
  });

  it('rejects a webhook without signature and does not call RPC', async () => {
    const response = await request(app.getHttpServer())
      .post('/payments/webhook')
      .set('Content-Type', 'application/json')
      .send('{"id":"evt_1"}')
      .expect(400);
    expect((response.body as { message: string }).message).toBe('Firma del webhook ausente.');
    expect(send).not.toHaveBeenCalled();
  });

  it('is not rate limited', async () => {
    for (let attempt = 0; attempt < 105; attempt += 1) {
      await request(app.getHttpServer())
        .post('/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('stripe-signature', 'sig')
        .send('{}')
        .expect(200);
    }
  });

  it('does not document the webhook in swagger', async () => {
    const response = await request(app.getHttpServer()).get('/docs-json').expect(200);
    const paths = (response.body as { paths: Record<string, unknown> }).paths;
    expect(paths['/payments/webhook']).toBeUndefined();
    expect(paths['/orders']).toBeDefined();
    expect(paths['/admin/orders/{id}']).toBeDefined();
  });

  it('still parses JSON bodies on other routes', async () => {
    send.mockResolvedValue({ id: orderId });
    await request(app.getHttpServer())
      .patch(`/admin/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: OrderStatus.SHIPPED })
      .expect(200);
    expect(send).toHaveBeenCalledWith(
      QUEUES.ORDER,
      ORDER_PATTERNS.UPDATE_STATUS,
      { id: orderId, status: OrderStatus.SHIPPED },
      expect.objectContaining({ userId: 'admin-1', role: Role.ADMIN }),
    );
  });

  it('rejects an admin status other than SHIPPED or CANCELLED', async () => {
    await request(app.getHttpServer())
      .patch(`/admin/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: OrderStatus.PAID })
      .expect(400);
    expect(send).not.toHaveBeenCalled();
  });
});

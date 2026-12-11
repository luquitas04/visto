import { jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { HealthIndicatorService, MicroserviceHealthIndicator } from '@nestjs/terminus';
import request from 'supertest';
import { RpcClient } from '../src/rpc/rpc-client.service.js';
import { setupApp } from '../src/app.setup.js';

describe('api-gateway configurable throttling', () => {
  const send = jest.fn<RpcClient['send']>();
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';
    process.env.CORS_ORIGINS = 'http://localhost:3001';
    process.env.RABBITMQ_URL = 'amqp://visto:visto@localhost:5672';
    process.env.JWT_ACCESS_SECRET = 'local-dev-access-secret-change-me-0123456789';
    process.env.LOGIN_THROTTLE_LIMIT = '3';
    process.env.THROTTLE_LIMIT = '5';

    const { AppModule } = await import('../src/app.module.js');
    const indicatorService = new HealthIndicatorService();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MicroserviceHealthIndicator)
      .useValue({ pingCheck: jest.fn(() => indicatorService.check('rabbitmq').up()) })
      .overrideProvider(RpcClient)
      .useValue({ send })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app, ['http://localhost:3001']);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.LOGIN_THROTTLE_LIMIT;
    delete process.env.THROTTLE_LIMIT;
  });

  it('applies LOGIN_THROTTLE_LIMIT to login', async () => {
    const body = { email: 'ana@example.com', password: 'secret123' };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app.getHttpServer()).post('/auth/login').send(body).expect(200);
    }
    await request(app.getHttpServer()).post('/auth/login').send(body).expect(429);
  });

  it('applies THROTTLE_LIMIT to other routes without counting login attempts', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer()).get('/users/me').expect(401);
    }
    await request(app.getHttpServer()).get('/users/me').expect(429);
  });
});

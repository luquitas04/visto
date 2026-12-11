import { jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { HealthIndicatorService, MicroserviceHealthIndicator } from '@nestjs/terminus';
import { AUTH_PATTERNS, QUEUES, Role } from '@visto/contracts';
import request from 'supertest';
import { RpcClient } from '../src/rpc/rpc-client.service.js';
import { setupApp } from '../src/app.setup.js';
import { TOO_MANY_REQUESTS_MESSAGE } from '../src/common/throttler.constants.js';

const JWT_SECRET = 'local-dev-access-secret-change-me-0123456789';

describe('api-gateway', () => {
  const send = jest.fn<RpcClient['send']>();
  let accessToken: string;
  let app: NestExpressApplication;
  let isRabbitUp = true;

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
      .useValue({
        pingCheck: jest.fn(() => {
          const session = indicatorService.check('rabbitmq');
          return isRabbitUp ? session.up() : session.down();
        }),
      })
      .overrideProvider(RpcClient)
      .useValue({ send })
      .compile();

    accessToken = await new JwtService().signAsync(
      { sub: 'user-1', email: 'ana@example.com', role: Role.CUSTOMER },
      { secret: JWT_SECRET, algorithm: 'HS256', expiresIn: 60 },
    );

    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app, ['http://localhost:3001']);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns 200 when RabbitMQ is up', async () => {
    isRabbitUp = true;
    const response = await request(app.getHttpServer()).get('/health').expect(200);
    expect((response.body as { status: string }).status).toBe('ok');
  });

  it('GET /health returns 503 when RabbitMQ is down', async () => {
    isRabbitUp = false;
    const response = await request(app.getHttpServer()).get('/health').expect(503);
    expect((response.body as { status: string }).status).toBe('error');
  });

  it('GET /docs returns 200', async () => {
    await request(app.getHttpServer()).get('/docs').redirects(1).expect(200);
  });

  it('sets helmet and correlation id headers', async () => {
    isRabbitUp = true;
    const response = await request(app.getHttpServer()).get('/health');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-correlation-id']).toBeDefined();
  });

  it('echoes the incoming correlation id', async () => {
    isRabbitUp = true;
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('x-correlation-id', 'trace-1');
    expect(response.headers['x-correlation-id']).toBe('trace-1');
  });

  describe('auth and users', () => {
    const registerBody = {
      email: 'ana@example.com',
      password: 'secret123',
      firstName: 'Ana',
      lastName: 'García',
    };

    beforeEach(() => {
      send.mockReset();
      send.mockResolvedValue({ ok: true });
    });

    it('POST /auth/register rejects an invalid body with the standard error shape', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ ...registerBody, email: 'bad' })
        .expect(400);
      const body = response.body as { statusCode: number; message: string[]; error: string };
      expect(body.statusCode).toBe(400);
      expect(body.error).toBe('Bad Request');
      expect(Array.isArray(body.message)).toBe(true);
      expect(send).not.toHaveBeenCalled();
    });

    it('POST /auth/register returns 201 and calls the auth service', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send(registerBody)
        .expect(201);
      expect(send).toHaveBeenCalledWith(QUEUES.AUTH, AUTH_PATTERNS.REGISTER, registerBody, {
        correlationId: response.headers['x-correlation-id'],
      });
    });

    it('GET /users/me returns 401 without a token', async () => {
      const response = await request(app.getHttpServer()).get('/users/me').expect(401);
      expect(response.body).toEqual({
        statusCode: 401,
        message: 'Sesión inválida o vencida.',
        error: 'Unauthorized',
      });
    });

    it('GET /users/me returns 200 with a valid token and forwards the user in meta', async () => {
      await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(send).toHaveBeenCalledWith(
        QUEUES.AUTH,
        AUTH_PATTERNS.GET_PROFILE,
        {},
        expect.objectContaining({ userId: 'user-1', role: Role.CUSTOMER }),
      );
    });

    it('PATCH /users/me rejects an empty body', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({})
        .expect(400);
      expect((response.body as { message: string }).message).toBe(
        'Enviá al menos un campo para actualizar.',
      );
    });

    it('POST /auth/logout returns 204 without a body', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ refreshToken: 'rt' })
        .expect(204);
      expect(response.text).toBe('');
    });

    it('keeps /health public', async () => {
      isRabbitUp = true;
      await request(app.getHttpServer()).get('/health').expect(200);
    });

    it('documents the six routes in swagger with bearer auth on protected ones', async () => {
      const response = await request(app.getHttpServer()).get('/docs-json').expect(200);
      type Operation = { security?: Record<string, unknown>[] };
      const paths = (response.body as { paths: Record<string, Record<string, Operation>> }).paths;
      expect(paths['/auth/register']?.post).toBeDefined();
      expect(paths['/auth/login']?.post).toBeDefined();
      expect(paths['/auth/refresh']?.post).toBeDefined();
      expect(paths['/auth/register']?.post?.security).toBeUndefined();
      expect(paths['/auth/login']?.post?.security).toBeUndefined();
      expect(paths['/auth/refresh']?.post?.security).toBeUndefined();
      expect(paths['/auth/logout']?.post?.security).toEqual([{ bearer: [] }]);
      expect(paths['/users/me']?.get?.security).toEqual([{ bearer: [] }]);
      expect(paths['/users/me']?.patch?.security).toEqual([{ bearer: [] }]);
    });

    it('documents error responses with the shared error schema', async () => {
      const response = await request(app.getHttpServer()).get('/docs-json').expect(200);
      type ErrorResponse = { content?: { 'application/json'?: { schema?: { $ref?: string } } } };
      type Operation = { responses: Record<string, ErrorResponse> };
      const paths = (response.body as { paths: Record<string, Record<string, Operation>> }).paths;
      const errorSchema = '#/components/schemas/ErrorResponseDto';
      const register = paths['/auth/register']?.post?.responses;
      expect(Object.keys(register ?? {})).toEqual(['201', '400', '409', '429', '503']);
      for (const status of ['400', '409', '429', '503']) {
        expect(register?.[status]?.content?.['application/json']?.schema?.$ref).toBe(errorSchema);
      }
      expect(Object.keys(paths['/users/me']?.get?.responses ?? {})).toContain('404');
    });

    it('POST /auth/login returns 429 on the 11th attempt within a minute', async () => {
      const body = { email: 'ana@example.com', password: 'secret123' };
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await request(app.getHttpServer()).post('/auth/login').send(body).expect(200);
      }
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send(body)
        .expect(429);
      expect(response.body).toEqual({
        statusCode: 429,
        message: TOO_MANY_REQUESTS_MESSAGE,
        error: 'Too Many Requests',
      });
    });
  });
});

import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  HealthIndicatorService,
  MicroserviceHealthIndicator,
  PrismaHealthIndicator,
  TerminusModule,
} from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

interface HealthBody {
  status: string;
  info?: Record<string, unknown>;
  error?: Record<string, unknown>;
}

async function buildApp(isDatabaseUp: boolean): Promise<INestApplication> {
  const indicatorService = new HealthIndicatorService();
  const moduleRef = await Test.createTestingModule({
    imports: [TerminusModule],
    controllers: [HealthController],
    providers: [
      { provide: PrismaService, useValue: {} },
      { provide: ConfigService, useValue: { get: () => 'amqp://localhost' } },
    ],
  })
    .overrideProvider(PrismaHealthIndicator)
    .useValue({
      pingCheck: () => {
        const session = indicatorService.check('database');
        return isDatabaseUp ? session.up() : session.down();
      },
    })
    .overrideProvider(MicroserviceHealthIndicator)
    .useValue({ pingCheck: () => indicatorService.check('rabbitmq').up() })
    .compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('HealthController', () => {
  it('returns 200 when database and rabbitmq are up', async () => {
    const app = await buildApp(true);
    const response = await request(app.getHttpServer() as Server).get('/health');
    const body = response.body as HealthBody;
    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.info).toHaveProperty('database');
    expect(body.info).toHaveProperty('rabbitmq');
    await app.close();
  });

  it('returns 503 when the database is down', async () => {
    const app = await buildApp(false);
    const response = await request(app.getHttpServer() as Server).get('/health');
    const body = response.body as HealthBody;
    expect(response.status).toBe(503);
    expect(body.error).toHaveProperty('database');
    await app.close();
  });
});

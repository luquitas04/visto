import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import { ClientProxy, ClientProxyFactory, Transport } from '@nestjs/microservices';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type MessageMeta,
  QUEUES,
  type RpcErrorBody,
  type RpcMessage,
  isRpcErrorBody,
} from '@visto/contracts';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { firstValueFrom } from 'rxjs';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { applyMigrations, startPostgres, startRabbit } from './containers.js';

const JWT_TEST_SECRET = 'integration-test-secret-with-at-least-32-chars';
const MANAGEMENT_PORT = 15672;

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
  rabbit: StartedRabbitMQContainer;
  postgres: StartedPostgreSqlContainer;
  send: <T>(pattern: string, data: unknown, meta?: Partial<MessageMeta>) => Promise<T>;
  sendExpectingError: (
    pattern: string,
    data: unknown,
    meta?: Partial<MessageMeta>,
  ) => Promise<RpcErrorBody>;
  resetData: () => Promise<void>;
  getQueueStats: () => Promise<{ messages: number; unacknowledged: number }>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const [postgres, rabbit] = await Promise.all([startPostgres(), startRabbit()]);
  const databaseUrl = postgres.getConnectionUri();
  await applyMigrations(databaseUrl);

  const amqpUrl = rabbit.getAmqpUrl();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: String(await findFreePort()),
    LOG_LEVEL: 'silent',
    DATABASE_URL: databaseUrl,
    RABBITMQ_URL: amqpUrl,
    JWT_ACCESS_SECRET: JWT_TEST_SECRET,
  });

  const { startHybridApp } = await import('@visto/nest-common');
  const { AppModule } = await import('../../src/app.module.js');
  const { PrismaService: PrismaServiceClass } = await import('../../src/prisma/prisma.service.js');
  const app = await startHybridApp(AppModule, QUEUES.AUTH);
  const prisma = app.get(PrismaServiceClass);

  const client: ClientProxy = ClientProxyFactory.create({
    transport: Transport.RMQ,
    options: { urls: [amqpUrl], queue: QUEUES.AUTH, queueOptions: { durable: true } },
  });
  await client.connect();

  const send = <T>(pattern: string, data: unknown, meta: Partial<MessageMeta> = {}): Promise<T> => {
    const message: RpcMessage<unknown> = { meta: { correlationId: randomUUID(), ...meta }, data };
    return firstValueFrom(client.send<T, RpcMessage<unknown>>(pattern, message));
  };

  const sendExpectingError = async (
    pattern: string,
    data: unknown,
    meta: Partial<MessageMeta> = {},
  ): Promise<RpcErrorBody> => {
    try {
      await send(pattern, data, meta);
    } catch (error) {
      if (isRpcErrorBody(error)) {
        return error;
      }
      throw new Error(`Expected an RpcErrorBody but received ${JSON.stringify(error)}`, {
        cause: error,
      });
    }
    throw new Error(`Expected ${pattern} to fail`);
  };

  const resetData = async (): Promise<void> => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE refresh_tokens, users CASCADE');
  };

  const getQueueStats = async (): Promise<{ messages: number; unacknowledged: number }> => {
    const url = `http://${rabbit.getHost()}:${rabbit.getMappedPort(MANAGEMENT_PORT)}/api/queues/%2F/${QUEUES.AUTH}`;
    const authorization = `Basic ${Buffer.from('guest:guest').toString('base64')}`;
    const response = await fetch(url, { headers: { authorization } });
    const body = (await response.json()) as {
      messages: number;
      messages_unacknowledged: number;
    };
    return { messages: body.messages, unacknowledged: body.messages_unacknowledged };
  };

  const close = async (): Promise<void> => {
    await client.close();
    await app.close();
    await Promise.all([postgres.stop(), rabbit.stop()]);
  };

  return {
    app,
    prisma,
    rabbit,
    postgres,
    send,
    sendExpectingError,
    resetData,
    getQueueStats,
    close,
  };
}

import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ClientProxy, ClientProxyFactory, Transport } from '@nestjs/microservices';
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
  baseUrl: string;
  send: <T>(pattern: string, data: unknown, meta?: Partial<MessageMeta>) => Promise<T>;
  sendExpectingError: (
    pattern: string,
    data: unknown,
    meta?: Partial<MessageMeta>,
  ) => Promise<RpcErrorBody>;
  resetData: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const [postgres, rabbit] = await Promise.all([startPostgres(), startRabbit()]);
  const databaseUrl = postgres.getConnectionUri();
  await applyMigrations(databaseUrl);

  const port = await findFreePort();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: String(port),
    LOG_LEVEL: 'silent',
    DATABASE_URL: databaseUrl,
    RABBITMQ_URL: rabbit.getAmqpUrl(),
  });

  const { startHybridApp } = await import('@visto/nest-common');
  const { AppModule } = await import('../../src/app.module.js');
  const { PrismaService: PrismaServiceClass } = await import('../../src/prisma/prisma.service.js');
  const app = await startHybridApp(AppModule, QUEUES.CATALOG);
  const prisma = app.get(PrismaServiceClass);

  const client: ClientProxy = ClientProxyFactory.create({
    transport: Transport.RMQ,
    options: {
      urls: [rabbit.getAmqpUrl()],
      queue: QUEUES.CATALOG,
      queueOptions: { durable: true },
    },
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
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE stock_reservation_items, stock_reservations, collection_products, collections, product_variants, products CASCADE',
    );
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
    baseUrl: `http://127.0.0.1:${port}`,
    send,
    sendExpectingError,
    resetData,
    close,
  };
}

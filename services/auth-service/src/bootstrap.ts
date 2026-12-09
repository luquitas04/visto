import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { QUEUES } from '@visto/contracts';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/env.validation.js';

export const PREFETCH_COUNT = 10;

export function buildRmqOptions(url: string): MicroserviceOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [url],
      queue: QUEUES.AUTH,
      queueOptions: { durable: true },
      noAck: false,
      prefetchCount: PREFETCH_COUNT,
    },
  };
}

export async function startApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  app.useLogger(app.get(Logger));
  app.connectMicroservice<MicroserviceOptions>(
    buildRmqOptions(config.get('RABBITMQ_URL', { infer: true })),
    { inheritAppConfig: true },
  );
  app.enableShutdownHooks();
  await app.startAllMicroservices();
  await app.listen(config.get('PORT', { infer: true }));
  return app;
}

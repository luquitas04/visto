import type { Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { MicroserviceOptions } from '@nestjs/microservices';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { QueueName } from '@visto/contracts';
import { Logger } from 'nestjs-pino';
import type { BaseEnvironmentVariables } from './env.validation.js';
import { buildRmqServerOptions } from './rmq.js';

export async function startHybridApp(
  appModule: Type<unknown>,
  queue: QueueName,
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(appModule, { bufferLogs: true });
  const config = app.get<ConfigService<BaseEnvironmentVariables, true>>(ConfigService);
  app.useLogger(app.get(Logger));
  app.connectMicroservice<MicroserviceOptions>(
    buildRmqServerOptions(config.get('RABBITMQ_URL', { infer: true }), queue),
    { inheritAppConfig: true },
  );
  app.enableShutdownHooks();
  await app.startAllMicroservices();
  await app.listen(config.get('PORT', { infer: true }));
  return app;
}

import type { DynamicModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule } from '@nestjs/microservices';
import type { QueueName } from '@visto/contracts';
import { buildRmqClientOptions } from './rmq.js';

export function registerRmqClient(token: string, queue: QueueName): DynamicModule {
  return ClientsModule.registerAsync([
    {
      name: token,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        buildRmqClientOptions(config.getOrThrow<string>('RABBITMQ_URL'), queue),
    },
  ]);
}

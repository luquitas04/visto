import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { QUEUES, type QueueName } from '@visto/contracts';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { RPC_CLIENT_TOKENS } from './rpc.constants.js';
import { RpcClient } from './rpc-client.service.js';

const queueNames = Object.values(QUEUES) as QueueName[];

@Global()
@Module({
  imports: [
    ClientsModule.registerAsync(
      queueNames.map((queue) => ({
        name: RPC_CLIENT_TOKENS[queue],
        inject: [ConfigService],
        useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
          transport: Transport.RMQ as const,
          options: {
            urls: [config.get('RABBITMQ_URL', { infer: true })],
            queue,
            queueOptions: { durable: true },
          },
        }),
      })),
    ),
  ],
  providers: [RpcClient],
  exports: [RpcClient],
})
export class RpcModule {}

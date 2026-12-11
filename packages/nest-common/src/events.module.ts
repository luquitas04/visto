import { type DynamicModule, Module } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { EVENT_SUBSCRIBERS, type QueueName } from '@visto/contracts';
import { PinoLogger } from 'nestjs-pino';
import { EventPublisher } from './event-publisher.js';
import { registerRmqClient } from './rpc-client.module.js';

export function getEventClientToken(queue: QueueName): string {
  return `EVENT_CLIENT_${queue}`;
}

export function getEventSubscriberQueues(): QueueName[] {
  return [...new Set(Object.values(EVENT_SUBSCRIBERS).flat())];
}

@Module({})
export class EventsModule {
  static forRoot(): DynamicModule {
    const queues = getEventSubscriberQueues();
    const tokens = queues.map(getEventClientToken);
    return {
      module: EventsModule,
      global: true,
      imports: queues.map((queue) => registerRmqClient(getEventClientToken(queue), queue)),
      providers: [
        {
          provide: EventPublisher,
          inject: [...tokens, PinoLogger],
          useFactory: (...args: unknown[]) => {
            const logger = args[args.length - 1] as PinoLogger;
            const clients = new Map<QueueName, ClientProxy>(
              queues.map((queue, index) => [queue, args[index] as ClientProxy]),
            );
            return new EventPublisher(clients, logger);
          },
        },
      ],
      exports: [EventPublisher],
    };
  }
}

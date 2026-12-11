import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import type { QueueName } from '@visto/contracts';

export const RMQ_PREFETCH_COUNT = 10;
export const RMQ_HEALTH_TIMEOUT_MS = 3000;

export function buildRmqServerOptions(url: string, queue: QueueName): MicroserviceOptions {
  return {
    transport: Transport.RMQ,
    options: {
      urls: [url],
      queue,
      queueOptions: { durable: true },
      noAck: false,
      prefetchCount: RMQ_PREFETCH_COUNT,
    },
  };
}

export function buildRmqClientOptions(url: string, queue: QueueName) {
  return {
    transport: Transport.RMQ as const,
    options: {
      urls: [url],
      queue,
      queueOptions: { durable: true },
    },
  };
}

export function buildRmqHealthCheckOptions(url: string, queue: QueueName) {
  return {
    transport: Transport.RMQ as const,
    options: {
      urls: [url],
      queue,
      queueOptions: { durable: true },
    },
    timeout: RMQ_HEALTH_TIMEOUT_MS,
  };
}

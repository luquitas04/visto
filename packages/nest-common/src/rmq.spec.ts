import { Transport } from '@nestjs/microservices';
import { QUEUES } from '@visto/contracts';
import {
  RMQ_HEALTH_TIMEOUT_MS,
  RMQ_PREFETCH_COUNT,
  buildRmqClientOptions,
  buildRmqHealthCheckOptions,
  buildRmqServerOptions,
} from './rmq.js';

const url = 'amqp://localhost:5672';

describe('buildRmqServerOptions', () => {
  it('builds durable manual-ack options for the given queue', () => {
    expect(buildRmqServerOptions(url, QUEUES.CART)).toEqual({
      transport: Transport.RMQ,
      options: {
        urls: [url],
        queue: QUEUES.CART,
        queueOptions: { durable: true },
        noAck: false,
        prefetchCount: RMQ_PREFETCH_COUNT,
      },
    });
  });
});

describe('buildRmqClientOptions', () => {
  it('builds durable client options for the given queue', () => {
    expect(buildRmqClientOptions(url, QUEUES.CATALOG)).toEqual({
      transport: Transport.RMQ,
      options: { urls: [url], queue: QUEUES.CATALOG, queueOptions: { durable: true } },
    });
  });
});

describe('buildRmqHealthCheckOptions', () => {
  it('builds the ping options with the timeout', () => {
    expect(buildRmqHealthCheckOptions(url, QUEUES.AUTH)).toEqual({
      transport: Transport.RMQ,
      options: { urls: [url], queue: QUEUES.AUTH, queueOptions: { durable: true } },
      timeout: RMQ_HEALTH_TIMEOUT_MS,
    });
  });
});

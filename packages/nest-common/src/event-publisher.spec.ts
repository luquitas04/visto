import { jest } from '@jest/globals';
import type { ClientProxy } from '@nestjs/microservices';
import { EVENTS, QUEUES, type QueueName } from '@visto/contracts';
import { of, throwError } from 'rxjs';
import { EventPublisher } from './event-publisher.js';

function buildClient(emit: jest.Mock = jest.fn(() => of(undefined))) {
  return { client: { emit } as unknown as ClientProxy, emit };
}

function buildPublisher(clients: Array<[QueueName, ClientProxy]>) {
  const info = jest.fn();
  return { publisher: new EventPublisher(new Map(clients), { info }), info };
}

describe('EventPublisher', () => {
  it('emits the message to every subscriber queue', async () => {
    const { client, emit } = buildClient();
    const { publisher, info } = buildPublisher([[QUEUES.ORDER, client]]);

    const message = await publisher.publish(
      EVENTS.PAYMENT_SUCCEEDED,
      { orderId: 'o1' },
      { correlationId: 'corr-1' },
    );

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(EVENTS.PAYMENT_SUCCEEDED, message);
    expect(typeof message.eventId).toBe('string');
    expect(typeof message.occurredAt).toBe('string');
    expect(message.correlationId).toBe('corr-1');
    expect(message.data).toEqual({ orderId: 'o1' });
    expect(info).toHaveBeenCalledWith(
      {
        event: EVENTS.PAYMENT_SUCCEEDED,
        eventId: message.eventId,
        correlationId: 'corr-1',
        queues: [QUEUES.ORDER],
      },
      'Event published',
    );
  });

  it('uses the provided eventId', async () => {
    const { publisher } = buildPublisher([[QUEUES.ORDER, buildClient().client]]);

    const message = await publisher.publish(
      EVENTS.PAYMENT_FAILED,
      {},
      {
        correlationId: 'c',
        eventId: 'evt-9',
      },
    );

    expect(message.eventId).toBe('evt-9');
  });

  it('does not emit when the event has no subscribers', async () => {
    const { client, emit } = buildClient();
    const { publisher } = buildPublisher([[QUEUES.ORDER, client]]);

    const message = await publisher.publish(
      EVENTS.ORDER_CREATED,
      { id: 1 },
      { correlationId: 'c' },
    );

    expect(emit).not.toHaveBeenCalled();
    expect(message.data).toEqual({ id: 1 });
  });

  it('rejects naming the event and queue when an emit fails', async () => {
    const failure = new Error('broker down');
    const { client } = buildClient(jest.fn(() => throwError(() => failure)));
    const { publisher } = buildPublisher([[QUEUES.ORDER, client]]);

    const result = publisher.publish(EVENTS.PAYMENT_FAILED, {}, { correlationId: 'c' });

    await expect(result).rejects.toThrow(
      `Failed to publish event ${EVENTS.PAYMENT_FAILED} to queue ${QUEUES.ORDER}`,
    );
    await expect(result).rejects.toHaveProperty('cause', failure);
  });

  it('rejects when no client is registered for a subscriber queue', async () => {
    const { publisher } = buildPublisher([]);

    await expect(
      publisher.publish(EVENTS.PAYMENT_FAILED, {}, { correlationId: 'c' }),
    ).rejects.toThrow(QUEUES.ORDER);
  });
});

import type { ClientProxy } from '@nestjs/microservices';
import {
  type EventMessage,
  type EventName,
  EVENT_SUBSCRIBERS,
  type QueueName,
} from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { lastValueFrom } from 'rxjs';
import { type BuildEventMessageOptions, buildEventMessage } from './event-message.js';

export class EventPublisher {
  constructor(
    private readonly clients: ReadonlyMap<QueueName, ClientProxy>,
    private readonly logger: Pick<PinoLogger, 'info'>,
  ) {}

  async publish<T>(
    event: EventName,
    data: T,
    options: BuildEventMessageOptions,
  ): Promise<EventMessage<T>> {
    const message = buildEventMessage(data, options);
    const queues = EVENT_SUBSCRIBERS[event];

    for (const queue of queues) {
      const client = this.clients.get(queue);
      if (!client) {
        throw new Error(`No event client registered for queue ${queue} (event ${event})`);
      }
      try {
        await lastValueFrom(client.emit(event, message), { defaultValue: undefined });
      } catch (error) {
        throw new Error(`Failed to publish event ${event} to queue ${queue}`, { cause: error });
      }
    }

    this.logger.info(
      { event, eventId: message.eventId, correlationId: message.correlationId, queues },
      'Event published',
    );
    return message;
  }
}

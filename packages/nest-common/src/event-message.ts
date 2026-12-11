import { randomUUID } from 'node:crypto';
import type { EventMessage } from '@visto/contracts';

export interface BuildEventMessageOptions {
  correlationId: string;
  eventId?: string;
}

export function buildEventMessage<T>(
  data: T,
  options: BuildEventMessageOptions,
  now: Date = new Date(),
): EventMessage<T> {
  return {
    eventId: options.eventId ?? randomUUID(),
    occurredAt: now.toISOString(),
    correlationId: options.correlationId,
    data,
  };
}

export function isEventMessage(value: unknown): value is EventMessage<unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.eventId === 'string' &&
    typeof candidate.occurredAt === 'string' &&
    typeof candidate.correlationId === 'string' &&
    'data' in candidate
  );
}

import type { Role } from './roles';

export interface MessageMeta {
  correlationId: string;
  userId?: string;
  role?: Role;
}

export interface RpcMessage<T> {
  meta: MessageMeta;
  data: T;
}

export interface EventMessage<T> {
  eventId: string;
  occurredAt: string;
  correlationId: string;
  data: T;
}

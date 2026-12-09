import { QUEUES, type QueueName } from '@visto/contracts';

export const RPC_CLIENT_TOKENS = {
  [QUEUES.AUTH]: 'RPC_CLIENT_AUTH',
  [QUEUES.CATALOG]: 'RPC_CLIENT_CATALOG',
  [QUEUES.CART]: 'RPC_CLIENT_CART',
  [QUEUES.ORDER]: 'RPC_CLIENT_ORDER',
  [QUEUES.PAYMENT]: 'RPC_CLIENT_PAYMENT',
} as const satisfies Record<QueueName, string>;

export const SERVICE_TIMEOUT_MESSAGE =
  'El servicio no respondió a tiempo. Intentá de nuevo en unos minutos.';

export const SERVICE_UNAVAILABLE_MESSAGE =
  'El servicio no está disponible en este momento. Intentá de nuevo en unos minutos.';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

type CorrelatedRequest = IncomingMessage & { correlationId?: string };

export function assignCorrelationId(req: CorrelatedRequest, res: ServerResponse): string {
  if (req.correlationId) {
    return req.correlationId;
  }
  const incoming = req.headers[CORRELATION_ID_HEADER];
  const headerValue = Array.isArray(incoming) ? incoming[0] : incoming;
  const correlationId = headerValue && headerValue.trim() !== '' ? headerValue : randomUUID();
  req.correlationId = correlationId;
  res.setHeader(CORRELATION_ID_HEADER, correlationId);
  return correlationId;
}

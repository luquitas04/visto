export interface RpcErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
}

export function isRpcErrorBody(value: unknown): value is RpcErrorBody {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const { message } = candidate;
  const hasValidMessage =
    typeof message === 'string' ||
    (Array.isArray(message) && message.every((item) => typeof item === 'string'));
  return (
    typeof candidate.statusCode === 'number' &&
    Number.isInteger(candidate.statusCode) &&
    typeof candidate.error === 'string' &&
    hasValidMessage
  );
}

import { POLL_INTERVAL_MS, POLL_TIMEOUT_MS } from './env';

export function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

export async function pollUntil<T>(
  fetchValue: () => Promise<T>,
  isDone: (value: T) => boolean,
  timeoutMs: number = POLL_TIMEOUT_MS,
  intervalMs: number = POLL_INTERVAL_MS,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await fetchValue();
  while (!isDone(value) && Date.now() < deadline) {
    await sleep(intervalMs);
    value = await fetchValue();
  }
  return value;
}

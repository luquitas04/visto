import { FAKE_STRIPE_URL } from './env';

export async function completeFakeSession(sessionId: string): Promise<number> {
  const response = await fetch(`${FAKE_STRIPE_URL}/__test/complete/${sessionId}`, {
    method: 'POST',
  });
  return response.status;
}

export async function readFakeSession(sessionId: string): Promise<{ status: string }> {
  const response = await fetch(`${FAKE_STRIPE_URL}/v1/checkout/sessions/${sessionId}`);
  return (await response.json()) as { status: string };
}

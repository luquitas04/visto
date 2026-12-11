import { jest } from '@jest/globals';
import { BadRequestException, type RawBodyRequest } from '@nestjs/common';
import { type MessageMeta, PAYMENT_PATTERNS, QUEUES } from '@visto/contracts';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator.js';
import type { RpcClient } from '../rpc/rpc-client.service.js';
import { MISSING_WEBHOOK_SIGNATURE_MESSAGE } from './payments.constants.js';

await import('@nestjs/core');
const { PaymentsWebhookController } = await import('./payments-webhook.controller.js');
const meta: MessageMeta = { correlationId: 'corr-1' };
const rawBody = Buffer.from('{"id":"evt_1"}  ');

function buildRequest(body: Buffer | undefined): RawBodyRequest<Request> {
  return { rawBody: body } as unknown as RawBodyRequest<Request>;
}

describe('PaymentsWebhookController', () => {
  const send = jest.fn<RpcClient['send']>();
  const controller = new PaymentsWebhookController({ send } as unknown as RpcClient);

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ received: true, isDuplicate: true });
  });

  it('is public and skips the throttler', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PaymentsWebhookController)).toBe(true);
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', PaymentsWebhookController)).toBe(true);
  });

  it('forwards the base64 raw body and signature and hides isDuplicate', async () => {
    await expect(controller.handleWebhook(buildRequest(rawBody), 'sig', meta)).resolves.toEqual({
      received: true,
    });
    expect(send).toHaveBeenCalledWith(
      QUEUES.PAYMENT,
      PAYMENT_PATTERNS.HANDLE_WEBHOOK,
      { rawBodyBase64: rawBody.toString('base64'), signature: 'sig' },
      meta,
    );
  });

  it.each([undefined, ''])('rejects signature %p without RPC', async (signature) => {
    await expect(
      controller.handleWebhook(buildRequest(rawBody), signature, meta),
    ).rejects.toThrow(new BadRequestException(MISSING_WEBHOOK_SIGNATURE_MESSAGE));
    expect(send).not.toHaveBeenCalled();
  });

  it('rejects a missing raw body without RPC', async () => {
    await expect(controller.handleWebhook(buildRequest(undefined), 'sig', meta)).rejects.toThrow(
      BadRequestException,
    );
    expect(send).not.toHaveBeenCalled();
  });
});

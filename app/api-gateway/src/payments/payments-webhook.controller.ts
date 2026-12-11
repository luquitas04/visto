import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  type HandleWebhookPayload,
  type HandleWebhookResult,
  type MessageMeta,
  PAYMENT_PATTERNS,
  QUEUES,
} from '@visto/contracts';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import {
  MISSING_WEBHOOK_SIGNATURE_MESSAGE,
  WEBHOOK_PATH,
  WEBHOOK_SIGNATURE_HEADER,
} from './payments.constants.js';

@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller()
export class PaymentsWebhookController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Post(WEBHOOK_PATH)
  @HttpCode(HttpStatus.OK)
  async handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers(WEBHOOK_SIGNATURE_HEADER) signature: string | undefined,
    @RequestMeta() meta: MessageMeta,
  ): Promise<{ received: true }> {
    if (!signature || !req.rawBody) {
      throw new BadRequestException(MISSING_WEBHOOK_SIGNATURE_MESSAGE);
    }
    await this.rpcClient.send<HandleWebhookResult, HandleWebhookPayload>(
      QUEUES.PAYMENT,
      PAYMENT_PATTERNS.HANDLE_WEBHOOK,
      { rawBodyBase64: req.rawBody.toString('base64'), signature },
      meta,
    );
    return { received: true };
  }
}

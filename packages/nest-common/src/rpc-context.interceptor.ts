import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { RmqContext } from '@nestjs/microservices';
import type { RpcMessage } from '@visto/contracts';
import type { Channel, Message } from 'amqplib';
import { PinoLogger } from 'nestjs-pino';
import { finalize, Observable } from 'rxjs';
import { isEventMessage } from './event-message.js';

@Injectable()
export class RpcContextInterceptor implements NestInterceptor {
  constructor(private readonly logger: PinoLogger) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'rpc') {
      return next.handle();
    }
    const rmqContext = context.switchToRpc().getContext<RmqContext>();
    const correlationId = this.readCorrelationId(context.switchToRpc().getData<unknown>());
    const pattern = rmqContext.getPattern();
    const startedAt = Date.now();
    let isAcked = false;

    const ack = (): void => {
      if (isAcked) {
        return;
      }
      isAcked = true;
      const channel = rmqContext.getChannelRef() as Channel;
      channel.ack(rmqContext.getMessage() as Message);
    };

    return new Observable<unknown>((subscriber) => {
      this.logger.runInContext(
        () => {
          const subscription = next
            .handle()
            .pipe(
              finalize(() => {
                this.logger.info(
                  { pattern, durationMs: Date.now() - startedAt },
                  'RPC message handled',
                );
                ack();
              }),
            )
            .subscribe(subscriber);
          subscriber.add(subscription);
        },
        { bindings: { correlationId } },
      );
    });
  }

  private readCorrelationId(data: unknown): string | undefined {
    if (isEventMessage(data)) {
      return data.correlationId;
    }
    if (typeof data !== 'object' || data === null || !('meta' in data)) {
      return undefined;
    }
    const { meta } = data as Partial<RpcMessage<unknown>>;
    return typeof meta?.correlationId === 'string' ? meta.correlationId : undefined;
  }
}

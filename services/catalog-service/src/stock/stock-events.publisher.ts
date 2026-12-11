import { Injectable } from '@nestjs/common';
import {
  EVENTS,
  type EventMessage,
  type StockDepletedData,
  type StockLowReachedData,
} from '@visto/contracts';
import { randomUUID } from 'node:crypto';
import { PinoLogger } from 'nestjs-pino';

@Injectable()
export class StockEventsPublisher {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(StockEventsPublisher.name);
  }

  publishLowStockReached(
    data: StockLowReachedData,
    correlationId?: string,
  ): EventMessage<StockLowReachedData> {
    const message = this.buildMessage(data, correlationId);
    this.logger.warn({ event: EVENTS.STOCK_LOW_REACHED, message }, 'Stock low reached');
    return message;
  }

  publishDepleted(
    data: StockDepletedData,
    correlationId?: string,
  ): EventMessage<StockDepletedData> {
    const message = this.buildMessage(data, correlationId);
    this.logger.warn({ event: EVENTS.STOCK_DEPLETED, message }, 'Stock depleted');
    return message;
  }

  private buildMessage<T>(data: T, correlationId?: string): EventMessage<T> {
    return {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      correlationId: correlationId ?? randomUUID(),
      data,
    };
  }
}

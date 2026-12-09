import { jest } from '@jest/globals';
import { EVENTS } from '@visto/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { StockEventsPublisher } from './stock-events.publisher.js';

function buildPublisher() {
  const logger = { setContext: jest.fn(), warn: jest.fn() };
  return { publisher: new StockEventsPublisher(logger as unknown as PinoLogger), logger };
}

const LOW_DATA = {
  variantId: 'v1',
  productId: 'p1',
  productName: 'Aviator',
  sku: 'AV-1',
  stock: 3,
  threshold: 10,
};

describe('StockEventsPublisher', () => {
  it('logs the low stock event with the given correlation id', () => {
    const { publisher, logger } = buildPublisher();

    const message = publisher.publishLowStockReached(LOW_DATA, 'corr-1');

    expect(message.correlationId).toBe('corr-1');
    expect(message.data).toEqual(LOW_DATA);
    expect(new Date(message.occurredAt).toISOString()).toBe(message.occurredAt);
    expect(logger.warn).toHaveBeenCalledWith(
      { event: EVENTS.STOCK_LOW_REACHED, message },
      'Stock low reached',
    );
  });

  it('logs the depleted event and generates a correlation id when missing', () => {
    const { publisher, logger } = buildPublisher();
    const data = { variantId: 'v1', productId: 'p1', productName: 'Aviator', sku: 'AV-1' };

    const message = publisher.publishDepleted(data);

    expect(message.correlationId).toEqual(expect.any(String));
    expect(message.correlationId).not.toBe('');
    expect(message.eventId).toEqual(expect.any(String));
    expect(logger.warn).toHaveBeenCalledWith(
      { event: EVENTS.STOCK_DEPLETED, message },
      'Stock depleted',
    );
  });
});

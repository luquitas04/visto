import { buildEventMessage, isEventMessage } from './event-message.js';

describe('buildEventMessage', () => {
  const now = new Date('2026-01-02T03:04:05.000Z');

  it('builds the envelope with a generated eventId', () => {
    const message = buildEventMessage({ orderId: 'o1' }, { correlationId: 'corr-1' }, now);

    expect(message.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(message.occurredAt).toBe('2026-01-02T03:04:05.000Z');
    expect(message.correlationId).toBe('corr-1');
    expect(message.data).toEqual({ orderId: 'o1' });
  });

  it('uses the provided eventId', () => {
    const message = buildEventMessage(1, { correlationId: 'c', eventId: 'evt-1' }, now);

    expect(message.eventId).toBe('evt-1');
  });
});

describe('isEventMessage', () => {
  const valid = { eventId: 'e', occurredAt: 't', correlationId: 'c', data: null };

  it('accepts a well formed event message', () => {
    expect(isEventMessage(valid)).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', 'x'],
    ['an rpc message', { meta: { correlationId: 'c' }, data: {} }],
    ['a missing eventId', { ...valid, eventId: undefined }],
    ['a non-string correlationId', { ...valid, correlationId: 1 }],
    ['a missing data key', { eventId: 'e', occurredAt: 't', correlationId: 'c' }],
  ])('rejects %s', (_label, value) => {
    expect(isEventMessage(value)).toBe(false);
  });
});

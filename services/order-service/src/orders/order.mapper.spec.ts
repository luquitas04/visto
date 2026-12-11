import { OrderCancelReason, OrderStatus } from '@visto/contracts';
import {
  CANCEL_REASON_FROM_DB,
  CANCEL_REASON_TO_DB,
  STATUS_FROM_DB,
  STATUS_TO_DB,
  toAdminOrderSummary,
  toOrderSummary,
  toOrderView,
  type OrderSummaryRecord,
  type OrderViewRecord,
} from './order.mapper.js';

const createdAt = new Date('2026-01-01T10:00:00.000Z');
const item = {
  variantId: 'v1',
  productId: 'p1',
  productSlug: 'gafas',
  productName: 'Gafas',
  colorName: 'Negro',
  sku: 'SKU1',
  imageUrl: 'http://img/1.png',
  unitPrice: 1000,
  quantity: 2,
  lineTotal: 2000,
};

function buildView(overrides: Partial<OrderViewRecord> = {}): OrderViewRecord {
  return {
    id: 'o1',
    userId: 'u1',
    status: 'PAID',
    total: 2000,
    itemCount: 2,
    cancelReason: null,
    expiresAt: new Date('2026-01-01T10:30:00.000Z'),
    paidAt: new Date('2026-01-01T10:10:00.000Z'),
    cancelledAt: null,
    shippedAt: null,
    createdAt,
    updatedAt: new Date('2026-01-01T10:10:00.000Z'),
    items: [item],
    ...overrides,
  };
}

function buildSummary(overrides: Partial<OrderSummaryRecord> = {}): OrderSummaryRecord {
  return {
    id: 'o1',
    userId: 'u1',
    status: 'PENDING_PAYMENT',
    total: 2000,
    itemCount: 2,
    createdAt,
    items: [{ imageUrl: 'http://img/1.png' }],
    ...overrides,
  };
}

describe('order mapper', () => {
  it('maps a full order view with ISO dates and null for missing ones', () => {
    expect(toOrderView(buildView())).toEqual({
      id: 'o1',
      userId: 'u1',
      status: OrderStatus.PAID,
      total: 2000,
      itemCount: 2,
      thumbnailUrl: 'http://img/1.png',
      createdAt: '2026-01-01T10:00:00.000Z',
      items: [item],
      cancelReason: null,
      expiresAt: '2026-01-01T10:30:00.000Z',
      paidAt: '2026-01-01T10:10:00.000Z',
      cancelledAt: null,
      shippedAt: null,
      updatedAt: '2026-01-01T10:10:00.000Z',
    });
  });

  it('maps cancellation data and a null thumbnail when there are no items', () => {
    const view = toOrderView(
      buildView({
        status: 'CANCELLED',
        cancelReason: 'EXPIRED',
        cancelledAt: new Date('2026-01-01T11:00:00.000Z'),
        items: [],
      }),
    );
    expect(view.status).toBe(OrderStatus.CANCELLED);
    expect(view.cancelReason).toBe(OrderCancelReason.EXPIRED);
    expect(view.cancelledAt).toBe('2026-01-01T11:00:00.000Z');
    expect(view.thumbnailUrl).toBeNull();
  });

  it('maps a summary using the first item image as thumbnail', () => {
    expect(toOrderSummary(buildSummary())).toEqual({
      id: 'o1',
      status: OrderStatus.PENDING_PAYMENT,
      total: 2000,
      itemCount: 2,
      thumbnailUrl: 'http://img/1.png',
      createdAt: '2026-01-01T10:00:00.000Z',
    });
  });

  it('uses a null thumbnail when the first item has no image or there are no items', () => {
    expect(toOrderSummary(buildSummary({ items: [{ imageUrl: null }] })).thumbnailUrl).toBeNull();
    expect(toOrderSummary(buildSummary({ items: [] })).thumbnailUrl).toBeNull();
  });

  it('adds the user id in the admin summary', () => {
    expect(toAdminOrderSummary(buildSummary())).toMatchObject({ id: 'o1', userId: 'u1' });
  });

  it('keeps enum maps consistent in both directions', () => {
    for (const [db, contract] of Object.entries(STATUS_FROM_DB)) {
      expect(STATUS_TO_DB[contract]).toBe(db);
    }
    for (const [db, contract] of Object.entries(CANCEL_REASON_FROM_DB)) {
      expect(CANCEL_REASON_TO_DB[contract]).toBe(db);
    }
  });
});

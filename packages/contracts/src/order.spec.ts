import { ADMIN_ORDER_TRANSITIONS, OrderStatus, canAdminTransition } from './order';

describe('admin order transitions', () => {
  it.each([
    [OrderStatus.PENDING_PAYMENT, OrderStatus.CANCELLED],
    [OrderStatus.PAID, OrderStatus.SHIPPED],
  ])('allows %s to %s', (from, to) => {
    expect(canAdminTransition(from, to)).toBe(true);
  });

  it.each([
    [OrderStatus.PENDING_PAYMENT, OrderStatus.SHIPPED],
    [OrderStatus.PENDING_PAYMENT, OrderStatus.PAID],
    [OrderStatus.PAID, OrderStatus.CANCELLED],
    [OrderStatus.CANCELLED, OrderStatus.SHIPPED],
    [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  ])('rejects %s to %s', (from, to) => {
    expect(canAdminTransition(from, to)).toBe(false);
  });

  it('defines transitions for every status', () => {
    expect(Object.keys(ADMIN_ORDER_TRANSITIONS).sort()).toEqual(Object.values(OrderStatus).sort());
  });
});

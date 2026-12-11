import { OrderStatus, PAGINATION } from '@visto/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AdminListOrdersQueryDto } from './admin-list-orders-query.dto.js';
import { ListOrdersQueryDto } from './list-orders-query.dto.js';
import { UpdateOrderStatusDto } from './update-order-status.dto.js';

function errorsOf<T extends object>(cls: new () => T, plain: object): string[] {
  return validateSync(plainToInstance(cls, plain)).map((error) => error.property);
}

describe('ListOrdersQueryDto', () => {
  it('applies pagination defaults', () => {
    const dto = plainToInstance(ListOrdersQueryDto, {});
    expect(dto).toMatchObject({
      page: PAGINATION.DEFAULT_PAGE,
      pageSize: PAGINATION.DEFAULT_PAGE_SIZE,
    });
    expect(validateSync(dto)).toHaveLength(0);
  });

  it('coerces numeric strings', () => {
    const dto = plainToInstance(ListOrdersQueryDto, { page: '2', pageSize: '10' });
    expect(dto).toMatchObject({ page: 2, pageSize: 10 });
  });

  it.each([{ page: '0' }, { page: 'x' }, { pageSize: '0' }, { pageSize: '51' }])(
    'rejects %p',
    (plain) => {
      expect(errorsOf(ListOrdersQueryDto, plain)).not.toHaveLength(0);
    },
  );

  it('accepts the max page size', () => {
    expect(errorsOf(ListOrdersQueryDto, { pageSize: String(PAGINATION.MAX_PAGE_SIZE) })).toEqual(
      [],
    );
  });
});

describe('AdminListOrdersQueryDto', () => {
  it('accepts a valid status and userId', () => {
    expect(
      errorsOf(AdminListOrdersQueryDto, {
        status: OrderStatus.PAID,
        userId: '3f1c2a4e-7b1d-4c55-9a0e-1b2c3d4e5f60',
      }),
    ).toEqual([]);
  });

  it('rejects an unknown status', () => {
    expect(errorsOf(AdminListOrdersQueryDto, { status: 'DONE' })).toEqual(['status']);
  });

  it('rejects a non-uuid userId', () => {
    expect(errorsOf(AdminListOrdersQueryDto, { userId: 'abc' })).toEqual(['userId']);
  });
});

describe('UpdateOrderStatusDto', () => {
  it.each([OrderStatus.SHIPPED, OrderStatus.CANCELLED])('accepts %s', (status) => {
    expect(errorsOf(UpdateOrderStatusDto, { status })).toEqual([]);
  });

  it.each([OrderStatus.PAID, OrderStatus.PENDING_PAYMENT, 'nope', undefined])(
    'rejects %p',
    (status) => {
      expect(errorsOf(UpdateOrderStatusDto, { status })).toEqual(['status']);
    },
  );
});

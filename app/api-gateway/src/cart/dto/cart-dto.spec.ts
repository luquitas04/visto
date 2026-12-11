import { CART_RULES } from '@visto/contracts';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AddWishlistItemDto } from '../../wishlist/dto/add-wishlist-item.dto.js';
import { AddCartItemDto } from './add-cart-item.dto.js';
import { UpdateCartItemDto } from './update-cart-item.dto.js';

const uuid = '3f1c2a4e-7b1d-4c55-9a0e-1b2c3d4e5f60';

async function errorFields<T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain));
  return errors.map((error) => error.property);
}

describe('AddCartItemDto', () => {
  it('accepts a valid body and the boundary quantities', async () => {
    expect(await errorFields(AddCartItemDto, { variantId: uuid, quantity: 1 })).toEqual([]);
    expect(
      await errorFields(AddCartItemDto, { variantId: uuid, quantity: CART_RULES.MAX_QUANTITY }),
    ).toEqual([]);
  });

  it('rejects an invalid variantId', async () => {
    expect(await errorFields(AddCartItemDto, { variantId: 'nope', quantity: 1 })).toEqual([
      'variantId',
    ]);
  });

  it.each([0, -1, 1.5, '2', CART_RULES.MAX_QUANTITY + 1])(
    'rejects quantity %p',
    async (quantity) => {
      expect(await errorFields(AddCartItemDto, { variantId: uuid, quantity })).toEqual([
        'quantity',
      ]);
    },
  );

  it('rejects missing fields', async () => {
    expect((await errorFields(AddCartItemDto, {})).sort()).toEqual(['quantity', 'variantId']);
  });
});

describe('UpdateCartItemDto', () => {
  it('accepts a valid quantity', async () => {
    expect(await errorFields(UpdateCartItemDto, { quantity: 4 })).toEqual([]);
  });

  it.each([0, -3, 2.2, CART_RULES.MAX_QUANTITY + 1])('rejects quantity %p', async (quantity) => {
    expect(await errorFields(UpdateCartItemDto, { quantity })).toEqual(['quantity']);
  });

  it('rejects a missing quantity', async () => {
    expect(await errorFields(UpdateCartItemDto, {})).toEqual(['quantity']);
  });
});

describe('AddWishlistItemDto', () => {
  it('accepts a valid uuid', async () => {
    expect(await errorFields(AddWishlistItemDto, { productId: uuid })).toEqual([]);
  });

  it('rejects an invalid or missing productId', async () => {
    expect(await errorFields(AddWishlistItemDto, { productId: '123' })).toEqual(['productId']);
    expect(await errorFields(AddWishlistItemDto, {})).toEqual(['productId']);
  });
});

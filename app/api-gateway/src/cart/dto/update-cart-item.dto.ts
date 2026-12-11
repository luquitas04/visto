import type { UpdateCartItemPayload } from '@visto/contracts';
import { QuantityField } from './cart-quantity.decorator.js';

export class UpdateCartItemDto implements Pick<UpdateCartItemPayload, 'quantity'> {
  @QuantityField()
  quantity!: number;
}

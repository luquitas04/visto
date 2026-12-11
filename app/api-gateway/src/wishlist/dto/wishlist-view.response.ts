import { ApiProperty } from '@nestjs/swagger';
import type { WishlistItemView, WishlistView } from '@visto/contracts';
import { ProductSummaryResponse } from '../../catalog/dto/product.response.js';

export class WishlistItemViewResponse implements WishlistItemView {
  @ApiProperty({ type: () => ProductSummaryResponse })
  product!: ProductSummaryResponse;

  @ApiProperty({ format: 'date-time' })
  addedAt!: string;
}

export class WishlistViewResponse implements WishlistView {
  @ApiProperty({ type: () => [WishlistItemViewResponse] })
  items!: WishlistItemViewResponse[];
}

import { ApiProperty } from '@nestjs/swagger';
import type { Paginated, PaginationMeta } from '@visto/contracts';
import { AdminProductResponse } from './admin-product.response.js';
import { ProductSummaryResponse } from './product.response.js';

export class PaginationMetaResponse implements PaginationMeta {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  pageSize!: number;

  @ApiProperty({ example: 20 })
  total!: number;
}

export class PaginatedProductSummaryResponse implements Paginated<ProductSummaryResponse> {
  @ApiProperty({ type: () => [ProductSummaryResponse] })
  data!: ProductSummaryResponse[];

  @ApiProperty({ type: () => PaginationMetaResponse })
  meta!: PaginationMetaResponse;
}

export class PaginatedAdminProductResponse implements Paginated<AdminProductResponse> {
  @ApiProperty({ type: () => [AdminProductResponse] })
  data!: AdminProductResponse[];

  @ApiProperty({ type: () => PaginationMetaResponse })
  meta!: PaginationMetaResponse;
}

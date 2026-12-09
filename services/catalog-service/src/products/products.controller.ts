import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CATALOG_PATTERNS,
  type GetProductPayload,
  type ListProductsPayload,
  type Paginated,
  type ProductDetail,
  type ProductSummary,
  type RpcMessage,
} from '@visto/contracts';
import { ProductsService } from './products.service.js';

@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @MessagePattern(CATALOG_PATTERNS.LIST_PRODUCTS)
  list(@Payload() message: RpcMessage<ListProductsPayload>): Promise<Paginated<ProductSummary>> {
    return this.productsService.list(message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.GET_PRODUCT)
  getBySlug(@Payload() message: RpcMessage<GetProductPayload>): Promise<ProductDetail> {
    return this.productsService.getBySlug(message.data);
  }
}

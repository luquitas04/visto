import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  type AdminGetProductPayload,
  type AdminListProductsPayload,
  type AdminProduct,
  CATALOG_PATTERNS,
  type CreateProductPayload,
  type DeleteProductPayload,
  type Paginated,
  type RpcMessage,
  type UpdateProductPayload,
} from '@visto/contracts';
import { AdminProductsService } from './admin-products.service.js';

@Controller()
export class AdminProductsController {
  constructor(private readonly adminProductsService: AdminProductsService) {}

  @MessagePattern(CATALOG_PATTERNS.ADMIN_LIST_PRODUCTS)
  list(@Payload() message: RpcMessage<AdminListProductsPayload>): Promise<Paginated<AdminProduct>> {
    return this.adminProductsService.list(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.ADMIN_GET_PRODUCT)
  get(@Payload() message: RpcMessage<AdminGetProductPayload>): Promise<AdminProduct> {
    return this.adminProductsService.get(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.CREATE_PRODUCT)
  create(@Payload() message: RpcMessage<CreateProductPayload>): Promise<AdminProduct> {
    return this.adminProductsService.create(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.UPDATE_PRODUCT)
  update(@Payload() message: RpcMessage<UpdateProductPayload>): Promise<AdminProduct> {
    return this.adminProductsService.update(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.DELETE_PRODUCT)
  remove(@Payload() message: RpcMessage<DeleteProductPayload>): Promise<AdminProduct> {
    return this.adminProductsService.remove(message.meta, message.data);
  }
}

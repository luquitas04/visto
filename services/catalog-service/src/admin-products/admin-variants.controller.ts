import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  type AdminVariant,
  CATALOG_PATTERNS,
  type CreateVariantPayload,
  type DeleteVariantPayload,
  type RpcMessage,
  type UpdateVariantPayload,
} from '@visto/contracts';
import { AdminVariantsService } from './admin-variants.service.js';

@Controller()
export class AdminVariantsController {
  constructor(private readonly adminVariantsService: AdminVariantsService) {}

  @MessagePattern(CATALOG_PATTERNS.CREATE_VARIANT)
  create(@Payload() message: RpcMessage<CreateVariantPayload>): Promise<AdminVariant> {
    return this.adminVariantsService.create(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.UPDATE_VARIANT)
  update(@Payload() message: RpcMessage<UpdateVariantPayload>): Promise<AdminVariant> {
    return this.adminVariantsService.update(message.meta, message.data);
  }

  @MessagePattern(CATALOG_PATTERNS.DELETE_VARIANT)
  remove(@Payload() message: RpcMessage<DeleteVariantPayload>): Promise<AdminVariant> {
    return this.adminVariantsService.remove(message.meta, message.data);
  }
}

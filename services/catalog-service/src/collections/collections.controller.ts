import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CATALOG_PATTERNS,
  type CollectionDetail,
  type GetCollectionPayload,
  type RpcMessage,
} from '@visto/contracts';
import { CollectionsService } from './collections.service.js';

@Controller()
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @MessagePattern(CATALOG_PATTERNS.GET_COLLECTION)
  getBySlug(@Payload() message: RpcMessage<GetCollectionPayload>): Promise<CollectionDetail> {
    return this.collectionsService.getBySlug(message.data);
  }
}

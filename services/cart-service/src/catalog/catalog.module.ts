import { Module } from '@nestjs/common';
import { QUEUES } from '@visto/contracts';
import { registerRmqClient } from '@visto/nest-common';
import { CATALOG_CLIENT_TOKEN } from './catalog.constants.js';
import { CatalogClient } from './catalog-client.service.js';

@Module({
  imports: [registerRmqClient(CATALOG_CLIENT_TOKEN, QUEUES.CATALOG)],
  providers: [CatalogClient],
  exports: [CatalogClient],
})
export class CatalogModule {}

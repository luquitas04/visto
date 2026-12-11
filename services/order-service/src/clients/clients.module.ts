import { Module } from '@nestjs/common';
import { QUEUES } from '@visto/contracts';
import { registerRmqClient } from '@visto/nest-common';
import { CartClient } from './cart-client.service.js';
import { CatalogClient } from './catalog-client.service.js';
import {
  CART_CLIENT_TOKEN,
  CATALOG_CLIENT_TOKEN,
  PAYMENT_CLIENT_TOKEN,
} from './clients.constants.js';
import { PaymentClient } from './payment-client.service.js';

@Module({
  imports: [
    registerRmqClient(CATALOG_CLIENT_TOKEN, QUEUES.CATALOG),
    registerRmqClient(CART_CLIENT_TOKEN, QUEUES.CART),
    registerRmqClient(PAYMENT_CLIENT_TOKEN, QUEUES.PAYMENT),
  ],
  providers: [CatalogClient, CartClient, PaymentClient],
  exports: [CatalogClient, CartClient, PaymentClient],
})
export class ClientsModule {}

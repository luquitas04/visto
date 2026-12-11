import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { STRIPE_CLIENT } from './stripe.constants.js';
import { createStripeClient } from './stripe.client.js';
import { StripeGateway } from './stripe.gateway.js';

@Module({
  providers: [
    {
      provide: STRIPE_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) =>
        createStripeClient({
          secretKey: config.get('STRIPE_SECRET_KEY', { infer: true }),
          apiBaseUrl: config.get('STRIPE_API_BASE_URL', { infer: true }),
        }),
    },
    StripeGateway,
  ],
  exports: [StripeGateway],
})
export class StripeModule {}

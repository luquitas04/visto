import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { STRIPE_CLIENT } from './stripe.constants.js';
import { StripeGateway } from './stripe.gateway.js';

@Module({
  providers: [
    {
      provide: STRIPE_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) =>
        new Stripe(config.get('STRIPE_SECRET_KEY', { infer: true })),
    },
    StripeGateway,
  ],
  exports: [StripeGateway],
})
export class StripeModule {}

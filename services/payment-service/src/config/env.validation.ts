import { BaseEnvironmentVariables, createEnvValidator } from '@visto/nest-common';
import { IsNotEmpty, IsOptional, IsString, IsUrl, Matches } from 'class-validator';

const URL_OPTIONS = { require_protocol: true, require_tld: false, protocols: ['http', 'https'] };

export class EnvironmentVariables extends BaseEnvironmentVariables {
  override PORT: number = 3105;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @Matches(/^sk_(test|live)_.+/, { message: 'STRIPE_SECRET_KEY must start with sk_test_ or sk_live_' })
  STRIPE_SECRET_KEY!: string;

  @Matches(/^whsec_.+/, { message: 'STRIPE_WEBHOOK_SECRET must start with whsec_' })
  STRIPE_WEBHOOK_SECRET!: string;

  @IsUrl(URL_OPTIONS)
  CHECKOUT_SUCCESS_URL!: string;

  @IsUrl(URL_OPTIONS)
  CHECKOUT_CANCEL_URL!: string;

  @IsOptional()
  @IsUrl(URL_OPTIONS)
  STRIPE_API_BASE_URL?: string;
}

export const validate = createEnvValidator(EnvironmentVariables);

import { DEFAULT_LOW_STOCK_THRESHOLD } from '@visto/contracts';
import { BaseEnvironmentVariables, createEnvValidator } from '@visto/nest-common';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class EnvironmentVariables extends BaseEnvironmentVariables {
  override PORT: number = 3102;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsInt()
  @Min(1)
  LOW_STOCK_THRESHOLD: number = DEFAULT_LOW_STOCK_THRESHOLD;
}

export const validate = createEnvValidator(EnvironmentVariables);

import { BaseEnvironmentVariables, createEnvValidator } from '@visto/nest-common';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class EnvironmentVariables extends BaseEnvironmentVariables {
  override PORT: number = 3103;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsInt()
  @Min(1)
  RPC_TIMEOUT_MS: number = 3000;
}

export const validate = createEnvValidator(EnvironmentVariables);

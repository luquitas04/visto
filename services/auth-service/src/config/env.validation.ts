import { BaseEnvironmentVariables, createEnvValidator } from '@visto/nest-common';
import { IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

const JWT_SECRET_MIN_LENGTH = 32;

export class EnvironmentVariables extends BaseEnvironmentVariables {
  override PORT: number = 3101;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(JWT_SECRET_MIN_LENGTH)
  JWT_ACCESS_SECRET!: string;

  @IsOptional()
  @IsString()
  ADMIN_EMAIL?: string;

  @IsOptional()
  @IsString()
  ADMIN_PASSWORD?: string;

  @IsOptional()
  @IsString()
  ADMIN_FIRST_NAME?: string;

  @IsOptional()
  @IsString()
  ADMIN_LAST_NAME?: string;
}

export const validate = createEnvValidator(EnvironmentVariables);

import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsNotEmpty, IsString, Max, Min, validateSync } from 'class-validator';

export enum NodeEnv {
  DEVELOPMENT = 'development',
  TEST = 'test',
  PRODUCTION = 'production',
}

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

export class BaseEnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.DEVELOPMENT;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  @IsNotEmpty()
  RABBITMQ_URL!: string;

  @IsIn(LOG_LEVELS)
  LOG_LEVEL: string = 'info';
}

export function createEnvValidator<T extends BaseEnvironmentVariables>(
  cls: new () => T,
): (config: Record<string, unknown>) => T {
  return (config) => {
    const definedConfig = Object.fromEntries(
      Object.entries(config).filter(([, value]) => value !== undefined && value !== ''),
    );
    const validated = plainToInstance(cls, definedConfig, {
      enableImplicitConversion: true,
    });
    const errors = validateSync(validated, { skipMissingProperties: false });
    if (errors.length > 0) {
      throw new Error(
        `Invalid environment variables: ${errors.map((error) => error.toString()).join('; ')}`,
      );
    }
    return validated;
  };
}

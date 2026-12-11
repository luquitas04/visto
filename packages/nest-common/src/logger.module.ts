import type { DynamicModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { type BaseEnvironmentVariables, NodeEnv } from './env.validation.js';

export function createLoggerModule(): DynamicModule {
  return LoggerModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService<BaseEnvironmentVariables, true>) => ({
      pinoHttp: {
        level: config.get('LOG_LEVEL', { infer: true }),
        transport:
          config.get('NODE_ENV', { infer: true }) === NodeEnv.DEVELOPMENT
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
      },
    }),
  });
}

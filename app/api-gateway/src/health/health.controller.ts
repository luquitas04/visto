import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Transport } from '@nestjs/microservices';
import { ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  type HealthCheckResult,
  MicroserviceHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { QUEUES } from '@visto/contracts';
import { Public } from '../common/decorators/public.decorator.js';
import type { EnvironmentVariables } from '../config/env.validation.js';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly microservice: MicroserviceHealthIndicator,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Get()
  @HealthCheck()
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () =>
        this.microservice.pingCheck('rabbitmq', {
          transport: Transport.RMQ,
          options: {
            urls: [this.config.get('RABBITMQ_URL', { infer: true })],
            queue: QUEUES.AUTH,
            queueOptions: { durable: true },
          },
          timeout: 3000,
        }),
    ]);
  }
}

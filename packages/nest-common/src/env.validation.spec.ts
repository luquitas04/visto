import { IsString } from 'class-validator';
import { BaseEnvironmentVariables, NodeEnv, createEnvValidator } from './env.validation.js';

class ServiceEnvironmentVariables extends BaseEnvironmentVariables {
  override PORT: number = 3999;

  @IsString()
  EXTRA!: string;
}

const validate = createEnvValidator(ServiceEnvironmentVariables);
const validConfig = { RABBITMQ_URL: 'amqp://localhost:5672', EXTRA: 'value' };

describe('createEnvValidator', () => {
  it('applies the base defaults and lets a subclass override PORT', () => {
    const result = validate(validConfig);
    expect(result.NODE_ENV).toBe(NodeEnv.DEVELOPMENT);
    expect(result.PORT).toBe(3999);
    expect(result.LOG_LEVEL).toBe('info');
  });

  it('keeps the base default when the subclass does not override it', () => {
    const result = createEnvValidator(BaseEnvironmentVariables)({ RABBITMQ_URL: 'amqp://x' });
    expect(result.PORT).toBe(3000);
  });

  it('converts PORT to a number', () => {
    expect(validate({ ...validConfig, PORT: '4000' }).PORT).toBe(4000);
  });

  it('ignores undefined and empty values', () => {
    expect(validate({ ...validConfig, PORT: '', LOG_LEVEL: undefined }).PORT).toBe(3999);
  });

  it('throws when RABBITMQ_URL is missing', () => {
    expect(() => validate({ ...validConfig, RABBITMQ_URL: undefined })).toThrow(
      /Invalid environment variables:[\s\S]*RABBITMQ_URL/,
    );
  });

  it('validates subclass fields', () => {
    expect(() => validate({ ...validConfig, EXTRA: undefined })).toThrow(/EXTRA/);
  });

  it('rejects an invalid NODE_ENV or LOG_LEVEL', () => {
    expect(() => validate({ ...validConfig, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
    expect(() => validate({ ...validConfig, LOG_LEVEL: 'loud' })).toThrow(/LOG_LEVEL/);
  });
});

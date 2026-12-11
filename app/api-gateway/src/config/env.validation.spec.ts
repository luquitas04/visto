import { NodeEnv, validate } from './env.validation.js';

const validConfig = {
  CORS_ORIGINS: 'http://localhost:3001',
  RABBITMQ_URL: 'amqp://visto:visto@localhost:5672',
  JWT_ACCESS_SECRET: 'local-dev-access-secret-change-me-0123456789',
};

describe('validate', () => {
  it('throws when RABBITMQ_URL is missing', () => {
    expect(() => validate({ ...validConfig, RABBITMQ_URL: undefined })).toThrow(/RABBITMQ_URL/);
  });

  it('throws when CORS_ORIGINS is missing', () => {
    expect(() => validate({ ...validConfig, CORS_ORIGINS: undefined })).toThrow(/CORS_ORIGINS/);
  });

  it('throws when JWT_ACCESS_SECRET is missing', () => {
    expect(() => validate({ ...validConfig, JWT_ACCESS_SECRET: undefined })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('rejects a JWT_ACCESS_SECRET shorter than 32 characters', () => {
    expect(() => validate({ ...validConfig, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('applies defaults', () => {
    expect(validate(validConfig).RPC_TIMEOUT_MS).toBe(5000);
    const result = validate(validConfig);
    expect(result.NODE_ENV).toBe(NodeEnv.DEVELOPMENT);
    expect(result.PORT).toBe(3000);
    expect(result.LOG_LEVEL).toBe('info');
  });

  it('converts PORT to a number', () => {
    expect(validate({ ...validConfig, PORT: '4000' }).PORT).toBe(4000);
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() => validate({ ...validConfig, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});

describe('validate RPC_TIMEOUT_MS', () => {
  const baseConfig = {
    CORS_ORIGINS: 'http://localhost:3001',
    RABBITMQ_URL: 'amqp://visto:visto@localhost:5672',
    JWT_ACCESS_SECRET: 'local-dev-access-secret-change-me-0123456789',
  };

  it('rejects values below 100', () => {
    expect(() => validate({ ...baseConfig, RPC_TIMEOUT_MS: '50' })).toThrow(/RPC_TIMEOUT_MS/);
  });

  it('defaults the throttle limits to 100 and 10', () => {
    const result = validate(validConfig);
    expect(result.THROTTLE_LIMIT).toBe(100);
    expect(result.LOGIN_THROTTLE_LIMIT).toBe(10);
  });

  it('converts the throttle limits to numbers', () => {
    const result = validate({ ...validConfig, THROTTLE_LIMIT: '5000', LOGIN_THROTTLE_LIMIT: '300' });
    expect(result.THROTTLE_LIMIT).toBe(5000);
    expect(result.LOGIN_THROTTLE_LIMIT).toBe(300);
  });

  it.each(['0', '-1', '1.5', 'abc'])('rejects THROTTLE_LIMIT=%s', (value) => {
    expect(() => validate({ ...validConfig, THROTTLE_LIMIT: value })).toThrow(/THROTTLE_LIMIT/);
  });

  it.each(['0', '-1', '1.5', 'abc'])('rejects LOGIN_THROTTLE_LIMIT=%s', (value) => {
    expect(() => validate({ ...validConfig, LOGIN_THROTTLE_LIMIT: value })).toThrow(
      /LOGIN_THROTTLE_LIMIT/,
    );
  });
});

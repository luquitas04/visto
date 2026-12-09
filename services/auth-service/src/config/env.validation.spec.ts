import { NodeEnv } from '@visto/nest-common';
import { validate } from './env.validation.js';

const validConfig = {
  RABBITMQ_URL: 'amqp://visto:visto@localhost:5672',
  DATABASE_URL: 'postgresql://visto:visto@localhost:5432/auth_db',
  JWT_ACCESS_SECRET: 'local-dev-secret-change-me-0123456789',
};

describe('validate', () => {
  it('throws when DATABASE_URL is missing', () => {
    expect(() => validate({ ...validConfig, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('throws when RABBITMQ_URL is missing', () => {
    expect(() => validate({ ...validConfig, RABBITMQ_URL: undefined })).toThrow(/RABBITMQ_URL/);
  });

  it('throws when JWT_ACCESS_SECRET is missing', () => {
    expect(() => validate({ ...validConfig, JWT_ACCESS_SECRET: undefined })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('throws when JWT_ACCESS_SECRET is shorter than 32 characters', () => {
    expect(() => validate({ ...validConfig, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('accepts the optional admin seed variables', () => {
    const result = validate({ ...validConfig, ADMIN_EMAIL: 'admin@visto.test' });
    expect(result.ADMIN_EMAIL).toBe('admin@visto.test');
    expect(result.ADMIN_PASSWORD).toBeUndefined();
  });

  it('applies defaults', () => {
    const result = validate(validConfig);
    expect(result.NODE_ENV).toBe(NodeEnv.DEVELOPMENT);
    expect(result.PORT).toBe(3101);
    expect(result.LOG_LEVEL).toBe('info');
  });

  it('converts PORT to a number', () => {
    expect(validate({ ...validConfig, PORT: '4000' }).PORT).toBe(4000);
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() => validate({ ...validConfig, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});

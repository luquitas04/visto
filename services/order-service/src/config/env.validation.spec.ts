import { NodeEnv } from '@visto/nest-common';
import { validate } from './env.validation.js';

const validConfig = {
  RABBITMQ_URL: 'amqp://visto:visto@localhost:5672',
  DATABASE_URL: 'postgresql://visto:visto@localhost:5432/order_db',
};

describe('validate', () => {
  it('throws when DATABASE_URL is missing', () => {
    expect(() => validate({ ...validConfig, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('throws when RABBITMQ_URL is missing', () => {
    expect(() => validate({ ...validConfig, RABBITMQ_URL: undefined })).toThrow(/RABBITMQ_URL/);
  });

  it('applies defaults', () => {
    const result = validate(validConfig);
    expect(result.NODE_ENV).toBe(NodeEnv.DEVELOPMENT);
    expect(result.PORT).toBe(3104);
    expect(result.LOG_LEVEL).toBe('info');
    expect(result.RPC_TIMEOUT_MS).toBe(3000);
  });

  it('converts PORT to a number', () => {
    expect(validate({ ...validConfig, PORT: '4000' }).PORT).toBe(4000);
  });

  it('converts RPC_TIMEOUT_MS to a number', () => {
    expect(validate({ ...validConfig, RPC_TIMEOUT_MS: '2000' }).RPC_TIMEOUT_MS).toBe(2000);
  });

  it('rejects an RPC_TIMEOUT_MS of 0', () => {
    expect(() => validate({ ...validConfig, RPC_TIMEOUT_MS: '0' })).toThrow(/RPC_TIMEOUT_MS/);
  });

  it('rejects a non numeric RPC_TIMEOUT_MS', () => {
    expect(() => validate({ ...validConfig, RPC_TIMEOUT_MS: 'slow' })).toThrow(/RPC_TIMEOUT_MS/);
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() => validate({ ...validConfig, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});

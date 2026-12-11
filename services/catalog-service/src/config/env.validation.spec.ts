import { DEFAULT_LOW_STOCK_THRESHOLD } from '@visto/contracts';
import { NodeEnv } from '@visto/nest-common';
import { validate } from './env.validation.js';

const validConfig = {
  RABBITMQ_URL: 'amqp://visto:visto@localhost:5672',
  DATABASE_URL: 'postgresql://visto:visto@localhost:5432/catalog_db',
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
    expect(result.PORT).toBe(3102);
    expect(result.LOG_LEVEL).toBe('info');
    expect(result.LOW_STOCK_THRESHOLD).toBe(DEFAULT_LOW_STOCK_THRESHOLD);
  });

  it('converts PORT to a number', () => {
    expect(validate({ ...validConfig, PORT: '4000' }).PORT).toBe(4000);
  });

  it('converts LOW_STOCK_THRESHOLD to a number', () => {
    expect(validate({ ...validConfig, LOW_STOCK_THRESHOLD: '25' }).LOW_STOCK_THRESHOLD).toBe(25);
  });

  it('rejects a LOW_STOCK_THRESHOLD of 0', () => {
    expect(() => validate({ ...validConfig, LOW_STOCK_THRESHOLD: '0' })).toThrow(
      /LOW_STOCK_THRESHOLD/,
    );
  });

  it('rejects a non numeric LOW_STOCK_THRESHOLD', () => {
    expect(() => validate({ ...validConfig, LOW_STOCK_THRESHOLD: 'many' })).toThrow(
      /LOW_STOCK_THRESHOLD/,
    );
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() => validate({ ...validConfig, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});

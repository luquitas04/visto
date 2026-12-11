import { NodeEnv } from '@visto/nest-common';
import { validate } from './env.validation.js';

const validConfig = {
  RABBITMQ_URL: 'amqp://visto:visto@localhost:5672',
  DATABASE_URL: 'postgresql://visto:visto@localhost:5432/payment_db',
  STRIPE_SECRET_KEY: 'sk_test_abc123',
  STRIPE_WEBHOOK_SECRET: 'whsec_abc123',
  CHECKOUT_SUCCESS_URL: 'http://localhost:3001/orders/{ORDER_ID}?checkout=success',
  CHECKOUT_CANCEL_URL: 'https://visto.example.com/orders/{ORDER_ID}?checkout=cancelled',
};

describe('validate', () => {
  it('accepts a valid configuration and applies defaults', () => {
    const result = validate(validConfig);
    expect(result.NODE_ENV).toBe(NodeEnv.DEVELOPMENT);
    expect(result.PORT).toBe(3105);
    expect(result.LOG_LEVEL).toBe('info');
  });

  it('converts PORT to a number', () => {
    expect(validate({ ...validConfig, PORT: '4000' }).PORT).toBe(4000);
  });

  it.each(['DATABASE_URL', 'RABBITMQ_URL', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'CHECKOUT_SUCCESS_URL', 'CHECKOUT_CANCEL_URL'])(
    'throws when %s is missing',
    (key) => {
      expect(() => validate({ ...validConfig, [key]: undefined })).toThrow(new RegExp(key));
    },
  );

  it('accepts a live secret key', () => {
    expect(validate({ ...validConfig, STRIPE_SECRET_KEY: 'sk_live_abc' }).STRIPE_SECRET_KEY).toBe(
      'sk_live_abc',
    );
  });

  it('rejects a secret key with an invalid prefix', () => {
    expect(() => validate({ ...validConfig, STRIPE_SECRET_KEY: 'pk_test_abc' })).toThrow(
      /STRIPE_SECRET_KEY/,
    );
  });

  it('rejects a webhook secret with an invalid prefix', () => {
    expect(() => validate({ ...validConfig, STRIPE_WEBHOOK_SECRET: 'abc' })).toThrow(
      /STRIPE_WEBHOOK_SECRET/,
    );
  });

  it('rejects a checkout url that is not http or https', () => {
    expect(() => validate({ ...validConfig, CHECKOUT_SUCCESS_URL: 'ftp://host/{ORDER_ID}' })).toThrow(
      /CHECKOUT_SUCCESS_URL/,
    );
    expect(() => validate({ ...validConfig, CHECKOUT_CANCEL_URL: 'not a url' })).toThrow(
      /CHECKOUT_CANCEL_URL/,
    );
  });

  it('leaves STRIPE_API_BASE_URL undefined by default', () => {
    expect(validate(validConfig).STRIPE_API_BASE_URL).toBeUndefined();
  });

  it('accepts a STRIPE_API_BASE_URL without tld', () => {
    expect(
      validate({ ...validConfig, STRIPE_API_BASE_URL: 'http://fake-stripe:12111' })
        .STRIPE_API_BASE_URL,
    ).toBe('http://fake-stripe:12111');
  });

  it('rejects an invalid STRIPE_API_BASE_URL', () => {
    expect(() => validate({ ...validConfig, STRIPE_API_BASE_URL: 'ftp://host' })).toThrow(
      /STRIPE_API_BASE_URL/,
    );
    expect(() => validate({ ...validConfig, STRIPE_API_BASE_URL: 'not a url' })).toThrow(
      /STRIPE_API_BASE_URL/,
    );
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() => validate({ ...validConfig, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});

import { createStripeClient } from './stripe.client.js';

describe('createStripeClient', () => {
  it('uses the default Stripe API when no base url is given', () => {
    const client = createStripeClient({ secretKey: 'sk_test_abc' });
    expect(client.getApiField('host')).toBe('api.stripe.com');
    expect(client.getApiField('protocol')).toBe('https');
  });

  it('points the client to a custom http base url', () => {
    const client = createStripeClient({
      secretKey: 'sk_test_abc',
      apiBaseUrl: 'http://fake-stripe:12111',
    });
    expect(client.getApiField('host')).toBe('fake-stripe');
    expect(String(client.getApiField('port'))).toBe('12111');
    expect(client.getApiField('protocol')).toBe('http');
  });

  it('defaults the port from the protocol', () => {
    const http = createStripeClient({ secretKey: 'sk_test_abc', apiBaseUrl: 'http://stripe.local' });
    const https = createStripeClient({ secretKey: 'sk_test_abc', apiBaseUrl: 'https://stripe.local' });
    expect(String(http.getApiField('port'))).toBe('80');
    expect(String(https.getApiField('port'))).toBe('443');
    expect(https.getApiField('protocol')).toBe('https');
  });
});

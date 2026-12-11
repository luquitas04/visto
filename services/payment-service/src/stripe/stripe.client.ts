import Stripe from 'stripe';

const DEFAULT_HTTPS_PORT = 443;
const DEFAULT_HTTP_PORT = 80;

export interface StripeClientOptions {
  secretKey: string;
  apiBaseUrl?: string;
}

export function createStripeClient({ secretKey, apiBaseUrl }: StripeClientOptions): Stripe {
  if (!apiBaseUrl) {
    return new Stripe(secretKey);
  }
  const url = new URL(apiBaseUrl);
  const protocol = url.protocol === 'http:' ? 'http' : 'https';
  const defaultPort = protocol === 'http' ? DEFAULT_HTTP_PORT : DEFAULT_HTTPS_PORT;
  return new Stripe(secretKey, {
    host: url.hostname,
    port: url.port ? Number(url.port) : defaultPort,
    protocol,
  });
}

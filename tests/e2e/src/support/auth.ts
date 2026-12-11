import { randomUUID } from 'node:crypto';
import { api } from './api';
import { ADMIN_EMAIL, ADMIN_PASSWORD, CUSTOMER_PASSWORD } from './env';

export interface Customer {
  email: string;
  password: string;
  token: string;
}

interface AuthBody {
  tokens: { accessToken: string };
}

export function buildEmail(label: string): string {
  return `e2e-${label}-${randomUUID().slice(0, 8)}@example.com`;
}

export async function registerCustomer(label: string): Promise<Customer> {
  const email = buildEmail(label);
  const response = await api()
    .post('/auth/register')
    .send({ email, password: CUSTOMER_PASSWORD, firstName: 'E2E', lastName: label })
    .expect(201);
  const body = response.body as AuthBody;
  return { email, password: CUSTOMER_PASSWORD, token: body.tokens.accessToken };
}

export const ADMIN_TOKEN_ENV_KEY = 'E2E_ADMIN_TOKEN';

export async function requestAdminToken(): Promise<string> {
  const response = await api()
    .post('/auth/login')
    .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    .expect(200);
  return (response.body as AuthBody).tokens.accessToken;
}

export async function loginAdmin(): Promise<string> {
  return process.env[ADMIN_TOKEN_ENV_KEY] ?? (await requestAdminToken());
}

import request from 'supertest';
import { API_URL } from './env';

export function api(): ReturnType<typeof request> {
  return request(API_URL);
}

export function bearer(token: string): string {
  return `Bearer ${token}`;
}

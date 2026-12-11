import { ADMIN_TOKEN_ENV_KEY, requestAdminToken } from './auth';

export default async function globalSetup(): Promise<void> {
  process.env[ADMIN_TOKEN_ENV_KEY] = await requestAdminToken();
}

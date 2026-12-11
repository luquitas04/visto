import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

const REPO_ROOT = resolve(dirname(__filename), '..', '..', '..', '..');
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

export function expireOrderInDatabase(orderId: string): void {
  if (!UUID_PATTERN.test(orderId)) {
    throw new Error(`Invalid order id: ${orderId}`);
  }
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'visto',
      '-d',
      'order_db',
      '-c',
      `UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = '${orderId}'`,
    ],
    { cwd: REPO_ROOT, stdio: 'pipe' },
  );
}

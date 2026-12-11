import { CATALOG_RULES } from '@visto/contracts';

export const DEFAULT_SLUG = 'product';

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CATALOG_RULES.SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
}

import { CATALOG_RULES } from '@visto/contracts';
import { slugify } from './slugify.js';

describe('slugify', () => {
  it('lowercases and joins words with dashes', () => {
    expect(slugify('Aviator Classic')).toBe('aviator-classic');
  });

  it('strips diacritics', () => {
    expect(slugify('Armazón Clásico Ñandú')).toBe('armazon-clasico-nandu');
  });

  it('replaces symbols, collapses and trims dashes', () => {
    expect(slugify('  --Retro & Co. (2026)!!  ')).toBe('retro-co-2026');
  });

  it('returns an empty string when nothing is alphanumeric', () => {
    expect(slugify('!!! ???')).toBe('');
  });

  it('truncates to the maximum length without a trailing dash', () => {
    const value = `${'a'.repeat(CATALOG_RULES.SLUG_MAX_LENGTH - 1)} bbbb`;
    const slug = slugify(value);
    expect(slug).toBe('a'.repeat(CATALOG_RULES.SLUG_MAX_LENGTH - 1));
    expect(slugify('x'.repeat(500))).toHaveLength(CATALOG_RULES.SLUG_MAX_LENGTH);
  });
});

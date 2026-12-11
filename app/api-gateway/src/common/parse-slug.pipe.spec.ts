import { NotFoundException } from '@nestjs/common';
import { CATALOG_RULES } from '@visto/contracts';
import { ParseSlugPipe } from './parse-slug.pipe.js';

describe('ParseSlugPipe', () => {
  const pipe = new ParseSlugPipe('Producto no encontrado.');

  it('returns a valid slug', () => {
    expect(pipe.transform('aviador-clasico-2')).toBe('aviador-clasico-2');
  });

  it.each(['No-Existe', 'a_b', '-a', 'a-', 'a--b', 'ñandú', '', 'a b'])('rejects %j', (value) => {
    expect(() => pipe.transform(value)).toThrow(NotFoundException);
    expect(() => pipe.transform(value)).toThrow('Producto no encontrado.');
  });

  it('rejects a slug longer than the maximum', () => {
    expect(() => pipe.transform('a'.repeat(CATALOG_RULES.SLUG_MAX_LENGTH + 1))).toThrow(
      NotFoundException,
    );
    expect(pipe.transform('a'.repeat(CATALOG_RULES.SLUG_MAX_LENGTH))).toHaveLength(
      CATALOG_RULES.SLUG_MAX_LENGTH,
    );
  });
});

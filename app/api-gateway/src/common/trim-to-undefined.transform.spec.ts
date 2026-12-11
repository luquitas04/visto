import { plainToInstance } from 'class-transformer';
import { TrimToUndefined } from './trim-to-undefined.transform.js';

class Sample {
  @TrimToUndefined()
  text?: unknown;
}

function transform(text: unknown): unknown {
  return plainToInstance(Sample, { text }).text;
}

describe('TrimToUndefined', () => {
  it('trims a string', () => {
    expect(transform('  gafas ')).toBe('gafas');
  });

  it('turns blank strings into undefined', () => {
    expect(transform('')).toBeUndefined();
    expect(transform('   ')).toBeUndefined();
  });

  it('leaves non-string values unchanged', () => {
    expect(transform(5)).toBe(5);
    expect(transform(null)).toBeNull();
  });
});

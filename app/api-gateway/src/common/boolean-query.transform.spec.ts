import { plainToInstance } from 'class-transformer';
import { BooleanQuery } from './boolean-query.transform.js';

class Sample {
  @BooleanQuery()
  flag?: unknown;
}

function transform(flag: unknown): unknown {
  return plainToInstance(Sample, { flag }).flag;
}

describe('BooleanQuery', () => {
  it('converts the strings true and false', () => {
    expect(transform('true')).toBe(true);
    expect(transform('false')).toBe(false);
  });

  it('leaves any other value unchanged so validation can reject it', () => {
    expect(transform('1')).toBe('1');
    expect(transform('TRUE')).toBe('TRUE');
    expect(transform('')).toBe('');
    expect(transform(undefined)).toBeUndefined();
  });
});

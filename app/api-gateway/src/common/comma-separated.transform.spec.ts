import { plainToInstance } from 'class-transformer';
import { CommaSeparated } from './comma-separated.transform.js';

class Sample {
  @CommaSeparated()
  values?: unknown;
}

function transform(values: unknown): unknown {
  return plainToInstance(Sample, { values }).values;
}

describe('CommaSeparated', () => {
  it('splits a comma-separated string', () => {
    expect(transform('AVIATOR,ROUND')).toEqual(['AVIATOR', 'ROUND']);
  });

  it('trims each value and drops empty ones', () => {
    expect(transform(' a , ,b,, ')).toEqual(['a', 'b']);
  });

  it('merges repeated query parameters', () => {
    expect(transform(['a,b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('turns an empty result into undefined', () => {
    expect(transform('')).toBeUndefined();
    expect(transform(' , ')).toBeUndefined();
    expect(transform([])).toBeUndefined();
  });

  it('keeps undefined and null untouched', () => {
    expect(transform(undefined)).toBeUndefined();
    expect(transform(null)).toBeNull();
  });

  it('returns non-string values unchanged so validation can reject them', () => {
    const nested = { a: 'b' };
    expect(transform(nested)).toEqual(nested);
    expect(transform(['a', nested])).toEqual(['a', nested]);
  });

  it('does not touch properties that are absent', () => {
    expect(plainToInstance(Sample, {}).values).toBeUndefined();
  });
});

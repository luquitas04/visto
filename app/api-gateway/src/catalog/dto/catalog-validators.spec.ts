import { hasUniqueSkus, isAssetUrl } from './catalog-validators.js';

describe('isAssetUrl', () => {
  it.each(['/images/a.jpg', 'https://cdn.example.com/a.jpg', '/'])('accepts %s', (value) => {
    expect(isAssetUrl(value)).toBe(true);
  });

  it.each(['', 'a.jpg', 'http://a.com/a.jpg', '//evil.com/a.jpg', '/\\evil.com', 5, null])(
    'rejects %j',
    (value) => {
      expect(isAssetUrl(value)).toBe(false);
    },
  );
});

describe('hasUniqueSkus', () => {
  it('accepts distinct skus and non-array values', () => {
    expect(hasUniqueSkus([{ sku: 'A' }, { sku: 'B' }])).toBe(true);
    expect(hasUniqueSkus('nope')).toBe(true);
  });

  it('rejects repeated skus', () => {
    expect(hasUniqueSkus([{ sku: 'A' }, { sku: 'A' }])).toBe(false);
  });

  it('ignores items without a sku', () => {
    expect(hasUniqueSkus([{}, null, { sku: 'A' }])).toBe(true);
  });
});

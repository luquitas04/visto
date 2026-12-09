import { CATALOG_RULES, DEFAULT_LOW_STOCK_THRESHOLD } from './catalog';

describe('catalog rules', () => {
  it.each(['aviador-clasico', 'redondo-2', 'a'])('accepts the slug %s', (slug) => {
    expect(CATALOG_RULES.SLUG_PATTERN.test(slug)).toBe(true);
  });

  it.each(['Aviador', 'aviador--clasico', '-aviador', 'aviador-', 'aviador clasico'])(
    'rejects the slug %s',
    (slug) => {
      expect(CATALOG_RULES.SLUG_PATTERN.test(slug)).toBe(false);
    },
  );

  it.each(['VIS-AVI-001', 'ABC123'])('accepts the sku %s', (sku) => {
    expect(CATALOG_RULES.SKU_PATTERN.test(sku)).toBe(true);
  });

  it.each(['vis-avi-001', 'VIS--001', 'VIS 001'])('rejects the sku %s', (sku) => {
    expect(CATALOG_RULES.SKU_PATTERN.test(sku)).toBe(false);
  });

  it.each(['#1A2B3C', '#ffffff'])('accepts the color %s', (hex) => {
    expect(CATALOG_RULES.COLOR_HEX_PATTERN.test(hex)).toBe(true);
  });

  it.each(['1A2B3C', '#FFF', '#GGGGGG'])('rejects the color %s', (hex) => {
    expect(CATALOG_RULES.COLOR_HEX_PATTERN.test(hex)).toBe(false);
  });

  it('keeps each measurement range consistent', () => {
    const ranges = [
      CATALOG_RULES.LENS_WIDTH_MM,
      CATALOG_RULES.BRIDGE_WIDTH_MM,
      CATALOG_RULES.TEMPLE_LENGTH_MM,
      CATALOG_RULES.FRAME_WIDTH_MM,
    ];
    ranges.forEach((range) => expect(range.MIN).toBeLessThan(range.MAX));
  });

  it('defaults the low stock threshold to 10 units', () => {
    expect(DEFAULT_LOW_STOCK_THRESHOLD).toBe(10);
  });
});

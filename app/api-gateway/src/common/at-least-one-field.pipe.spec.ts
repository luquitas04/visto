import { AtLeastOneFieldPipe, EMPTY_UPDATE_MESSAGE } from './at-least-one-field.pipe.js';

describe('AtLeastOneFieldPipe', () => {
  const pipe = new AtLeastOneFieldPipe();

  it('rejects an empty object', () => {
    expect(() => pipe.transform({})).toThrow(EMPTY_UPDATE_MESSAGE);
  });

  it('rejects an object with only undefined fields', () => {
    expect(() => pipe.transform({ firstName: undefined })).toThrow(EMPTY_UPDATE_MESSAGE);
  });

  it('returns the object when a field is present', () => {
    const value = { firstName: 'Ana' };
    expect(pipe.transform(value)).toBe(value);
  });
});

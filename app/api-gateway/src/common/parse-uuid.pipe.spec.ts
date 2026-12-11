import { BadRequestException } from '@nestjs/common';
import { INVALID_ID_MESSAGE, ParseUuidPipe } from './parse-uuid.pipe.js';

describe('ParseUuidPipe', () => {
  const pipe = new ParseUuidPipe();

  it('returns a valid uuid', () => {
    const id = '4b0c5a56-7f43-4c5e-9d5b-0c6a5d1a2b3c';
    expect(pipe.transform(id)).toBe(id);
  });

  it.each(['abc', '', '123', '4b0c5a56-7f43-4c5e-9d5b-0c6a5d1a2b3'])('rejects %j', (value) => {
    expect(() => pipe.transform(value)).toThrow(BadRequestException);
    expect(() => pipe.transform(value)).toThrow(INVALID_ID_MESSAGE);
  });
});

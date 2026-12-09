import { Transform } from 'class-transformer';

function splitCommaSeparated(value: unknown): unknown {
  if (value === undefined || value === null) {
    return value;
  }
  const rawItems: unknown[] = Array.isArray(value) ? value : [value];
  const strings = rawItems.filter((item): item is string => typeof item === 'string');
  if (strings.length !== rawItems.length) {
    return value;
  }
  const values = strings
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return values.length > 0 ? values : undefined;
}

export const CommaSeparated = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => splitCommaSeparated(value));

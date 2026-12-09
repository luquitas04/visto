import { NotFoundException, type PipeTransform } from '@nestjs/common';
import { CATALOG_RULES } from '@visto/contracts';

export class ParseSlugPipe implements PipeTransform<string, string> {
  constructor(private readonly notFoundMessage: string) {}

  transform(value: string): string {
    if (value.length > CATALOG_RULES.SLUG_MAX_LENGTH || !CATALOG_RULES.SLUG_PATTERN.test(value)) {
      throw new NotFoundException(this.notFoundMessage);
    }
    return value;
  }
}

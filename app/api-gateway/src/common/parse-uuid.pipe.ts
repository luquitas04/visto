import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { isUUID } from 'class-validator';

export const INVALID_ID_MESSAGE = 'El identificador no es válido.';

@Injectable()
export class ParseUuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isUUID(value)) {
      throw new BadRequestException(INVALID_ID_MESSAGE);
    }
    return value;
  }
}

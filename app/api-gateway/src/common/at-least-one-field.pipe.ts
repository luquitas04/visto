import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';

export const EMPTY_UPDATE_MESSAGE = 'Enviá al menos un campo para actualizar.';

@Injectable()
export class AtLeastOneFieldPipe implements PipeTransform<object, object> {
  transform(value: object): object {
    const hasDefinedField = Object.values(value).some((field) => field !== undefined);
    if (!hasDefinedField) {
      throw new BadRequestException(EMPTY_UPDATE_MESSAGE);
    }
    return value;
  }
}

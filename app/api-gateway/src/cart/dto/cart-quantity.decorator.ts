import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { CART_RULES } from '@visto/contracts';
import { IsInt, Max, Min } from 'class-validator';

const QUANTITY_RANGE_MESSAGE = `La cantidad debe estar entre 1 y ${CART_RULES.MAX_QUANTITY}.`;

export function QuantityField(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      type: Number,
      example: 1,
      minimum: 1,
      maximum: CART_RULES.MAX_QUANTITY,
    }),
    IsInt({ message: 'La cantidad debe ser un número entero.' }),
    Min(1, { message: QUANTITY_RANGE_MESSAGE }),
    Max(CART_RULES.MAX_QUANTITY, { message: QUANTITY_RANGE_MESSAGE }),
  );
}

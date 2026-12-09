import { ApiProperty } from '@nestjs/swagger';
import type { RpcErrorBody } from '@visto/contracts';

export class ErrorResponseDto implements RpcErrorBody {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Datos inválidos.',
  })
  message!: string | string[];

  @ApiProperty({ example: 'Bad Request' })
  error!: string;
}

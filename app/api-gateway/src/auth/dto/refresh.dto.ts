import { ApiProperty } from '@nestjs/swagger';
import type { RefreshPayload } from '@visto/contracts';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RefreshDto implements RefreshPayload {
  @ApiProperty({ maxLength: 512 })
  @IsString({ message: 'El refresh token debe ser un texto.' })
  @IsNotEmpty({ message: 'El refresh token es obligatorio.' })
  @MaxLength(512, { message: 'El refresh token no es válido.' })
  refreshToken!: string;
}

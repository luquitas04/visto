import { ApiPropertyOptional } from '@nestjs/swagger';
import type { UpdateProfilePayload } from '@visto/contracts';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/trim.transform.js';

export class UpdateProfileDto implements UpdateProfilePayload {
  @ApiPropertyOptional({ example: 'Ana', maxLength: 100 })
  @IsOptional()
  @Trim()
  @IsString({ message: 'El nombre debe ser un texto.' })
  @IsNotEmpty({ message: 'El nombre no puede estar vacío.' })
  @MaxLength(100, { message: 'El nombre no puede superar los 100 caracteres.' })
  firstName?: string;

  @ApiPropertyOptional({ example: 'García', maxLength: 100 })
  @IsOptional()
  @Trim()
  @IsString({ message: 'El apellido debe ser un texto.' })
  @IsNotEmpty({ message: 'El apellido no puede estar vacío.' })
  @MaxLength(100, { message: 'El apellido no puede superar los 100 caracteres.' })
  lastName?: string;
}

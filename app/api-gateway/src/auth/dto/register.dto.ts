import { ApiProperty } from '@nestjs/swagger';
import { PASSWORD_RULES, type RegisterPayload } from '@visto/contracts';
import { IsEmail, IsNotEmpty, IsString, Length, MaxLength } from 'class-validator';
import { Trim } from '../../common/trim.transform.js';

export class RegisterDto implements RegisterPayload {
  @ApiProperty({ example: 'ana@example.com', maxLength: 254 })
  @IsEmail({}, { message: 'El email no es válido.' })
  @MaxLength(254, { message: 'El email no puede superar los 254 caracteres.' })
  email!: string;

  @ApiProperty({ minLength: PASSWORD_RULES.MIN_LENGTH, maxLength: PASSWORD_RULES.MAX_LENGTH })
  @IsString({ message: 'La contraseña debe ser un texto.' })
  @Length(PASSWORD_RULES.MIN_LENGTH, PASSWORD_RULES.MAX_LENGTH, {
    message: `La contraseña debe tener entre ${PASSWORD_RULES.MIN_LENGTH} y ${PASSWORD_RULES.MAX_LENGTH} caracteres.`,
  })
  password!: string;

  @ApiProperty({ example: 'Ana', maxLength: 100 })
  @Trim()
  @IsString({ message: 'El nombre debe ser un texto.' })
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  @MaxLength(100, { message: 'El nombre no puede superar los 100 caracteres.' })
  firstName!: string;

  @ApiProperty({ example: 'García', maxLength: 100 })
  @Trim()
  @IsString({ message: 'El apellido debe ser un texto.' })
  @IsNotEmpty({ message: 'El apellido es obligatorio.' })
  @MaxLength(100, { message: 'El apellido no puede superar los 100 caracteres.' })
  lastName!: string;
}

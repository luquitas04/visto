import { ApiProperty } from '@nestjs/swagger';
import type { LoginPayload } from '@visto/contracts';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto implements LoginPayload {
  @ApiProperty({ example: 'ana@example.com' })
  @IsEmail({}, { message: 'El email no es válido.' })
  email!: string;

  @ApiProperty()
  @IsString({ message: 'La contraseña debe ser un texto.' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria.' })
  password!: string;
}

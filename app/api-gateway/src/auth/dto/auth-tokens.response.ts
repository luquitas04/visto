import { ApiProperty } from '@nestjs/swagger';
import type { AuthTokens } from '@visto/contracts';

export class AuthTokensResponse implements AuthTokens {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ description: 'Segundos de vida del access token.' })
  accessTokenExpiresIn!: number;
}

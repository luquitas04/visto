import { ApiProperty } from '@nestjs/swagger';
import type { AuthResult } from '@visto/contracts';
import { UserProfileResponse } from '../../users/dto/user-profile.response.js';
import { AuthTokensResponse } from './auth-tokens.response.js';

export class AuthResultResponse implements AuthResult {
  @ApiProperty({ type: UserProfileResponse })
  user!: UserProfileResponse;

  @ApiProperty({ type: AuthTokensResponse })
  tokens!: AuthTokensResponse;
}

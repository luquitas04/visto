import { Body, Controller, Get, HttpStatus, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  AUTH_PATTERNS,
  type MessageMeta,
  QUEUES,
  type UpdateProfilePayload,
  type UserProfile,
} from '@visto/contracts';
import { AtLeastOneFieldPipe } from '../common/at-least-one-field.pipe.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UserProfileResponse } from './dto/user-profile.response.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Get('me')
  @ApiOkResponse({ type: UserProfileResponse })
  @ApiErrorResponses(
    HttpStatus.UNAUTHORIZED,
    { status: HttpStatus.NOT_FOUND, description: 'Usuario no encontrado.' },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  getProfile(@RequestMeta() meta: MessageMeta): Promise<UserProfile> {
    return this.rpcClient.send<UserProfile, Record<string, never>>(
      QUEUES.AUTH,
      AUTH_PATTERNS.GET_PROFILE,
      {},
      meta,
    );
  }

  @Patch('me')
  @ApiBody({ type: UpdateProfileDto })
  @ApiOkResponse({ type: UserProfileResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    { status: HttpStatus.NOT_FOUND, description: 'Usuario no encontrado.' },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  updateProfile(
    @Body(new AtLeastOneFieldPipe()) dto: UpdateProfileDto,
    @RequestMeta() meta: MessageMeta,
  ): Promise<UserProfile> {
    return this.rpcClient.send<UserProfile, UpdateProfilePayload>(
      QUEUES.AUTH,
      AUTH_PATTERNS.UPDATE_PROFILE,
      dto,
      meta,
    );
  }
}

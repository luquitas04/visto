import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  AUTH_PATTERNS,
  type AuthResult,
  type LoginPayload,
  type LogoutPayload,
  QUEUES,
  type MessageMeta,
  type RefreshPayload,
  type RegisterPayload,
} from '@visto/contracts';
import { Public } from '../common/decorators/public.decorator.js';
import { RequestMeta } from '../common/request-meta.decorator.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { RpcClient } from '../rpc/rpc-client.service.js';
import { AuthResultResponse } from './dto/auth-result.response.js';
import { LoginDto } from './dto/login.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';

export const LOGIN_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly rpcClient: RpcClient) {}

  @Public()
  @Post('register')
  @ApiBody({ type: RegisterDto })
  @ApiCreatedResponse({ type: AuthResultResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    {
      status: HttpStatus.CONFLICT,
      description: 'El email ya está registrado.',
      message: 'Ya existe una cuenta con ese email.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  register(@Body() dto: RegisterDto, @RequestMeta() meta: MessageMeta): Promise<AuthResult> {
    return this.rpcClient.send<AuthResult, RegisterPayload>(
      QUEUES.AUTH,
      AUTH_PATTERNS.REGISTER,
      dto,
      meta,
    );
  }

  @Public()
  @Throttle(LOGIN_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({ type: AuthResultResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    {
      status: HttpStatus.UNAUTHORIZED,
      description: 'Credenciales inválidas.',
      message: 'Email o contraseña incorrectos.',
    },
    {
      status: HttpStatus.TOO_MANY_REQUESTS,
      description: 'Demasiados intentos de inicio de sesión.',
    },
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  login(@Body() dto: LoginDto, @RequestMeta() meta: MessageMeta): Promise<AuthResult> {
    return this.rpcClient.send<AuthResult, LoginPayload>(
      QUEUES.AUTH,
      AUTH_PATTERNS.LOGIN,
      dto,
      meta,
    );
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiBody({ type: RefreshDto })
  @ApiOkResponse({ type: AuthResultResponse })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  refresh(@Body() dto: RefreshDto, @RequestMeta() meta: MessageMeta): Promise<AuthResult> {
    return this.rpcClient.send<AuthResult, RefreshPayload>(
      QUEUES.AUTH,
      AUTH_PATTERNS.REFRESH,
      dto,
      meta,
    );
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: LogoutDto })
  @ApiNoContentResponse({ description: 'Sesión cerrada.' })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  async logout(@Body() dto: LogoutDto, @RequestMeta() meta: MessageMeta): Promise<void> {
    await this.rpcClient.send<unknown, LogoutPayload>(QUEUES.AUTH, AUTH_PATTERNS.LOGOUT, dto, meta);
  }
}

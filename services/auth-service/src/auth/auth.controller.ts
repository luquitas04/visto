import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  AUTH_PATTERNS,
  type AuthResult,
  type LoginPayload,
  type LogoutPayload,
  type RefreshPayload,
  type RegisterPayload,
  type RpcMessage,
  type UpdateProfilePayload,
  type UserProfile,
} from '@visto/contracts';
import { AuthService } from './auth.service.js';

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @MessagePattern(AUTH_PATTERNS.REGISTER)
  register(@Payload() message: RpcMessage<RegisterPayload>): Promise<AuthResult> {
    return this.authService.register(message.data);
  }

  @MessagePattern(AUTH_PATTERNS.LOGIN)
  login(@Payload() message: RpcMessage<LoginPayload>): Promise<AuthResult> {
    return this.authService.login(message.data);
  }

  @MessagePattern(AUTH_PATTERNS.REFRESH)
  refresh(@Payload() message: RpcMessage<RefreshPayload>): Promise<AuthResult> {
    return this.authService.refresh(message.data);
  }

  @MessagePattern(AUTH_PATTERNS.LOGOUT)
  logout(@Payload() message: RpcMessage<LogoutPayload>): Promise<null> {
    return this.authService.logout(message.meta, message.data);
  }

  @MessagePattern(AUTH_PATTERNS.GET_PROFILE)
  getProfile(@Payload() message: RpcMessage<undefined>): Promise<UserProfile> {
    return this.authService.getProfile(message.meta);
  }

  @MessagePattern(AUTH_PATTERNS.UPDATE_PROFILE)
  updateProfile(@Payload() message: RpcMessage<UpdateProfilePayload>): Promise<UserProfile> {
    return this.authService.updateProfile(message.meta, message.data);
  }
}

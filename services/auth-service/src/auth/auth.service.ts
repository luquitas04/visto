import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AuthResult,
  LoginPayload,
  LogoutPayload,
  MessageMeta,
  RefreshPayload,
  RegisterPayload,
  UpdateProfilePayload,
  UserProfile,
} from '@visto/contracts';
import { requireUserId } from '../common/require-user-id.js';
import { createRpcError } from '../common/rpc-error.js';
import { TokenService } from '../tokens/token.service.js';
import { UsersService } from '../users/users.service.js';
import { PasswordService } from './password.service.js';

export const EMAIL_TAKEN_MESSAGE = 'Ya existe una cuenta con ese email.';
export const INVALID_CREDENTIALS_MESSAGE = 'Email o contraseña incorrectos.';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly tokenService: TokenService,
    private readonly passwordService: PasswordService,
  ) {}

  async register(payload: RegisterPayload): Promise<AuthResult> {
    const existing = await this.usersService.findByEmail(payload.email);
    if (existing) {
      throw createRpcError(HttpStatus.CONFLICT, EMAIL_TAKEN_MESSAGE);
    }
    const passwordHash = await this.passwordService.hash(payload.password);
    const user = await this.usersService.create({
      email: payload.email,
      passwordHash,
      firstName: payload.firstName,
      lastName: payload.lastName,
    });
    if (!user) {
      throw createRpcError(HttpStatus.CONFLICT, EMAIL_TAKEN_MESSAGE);
    }
    const tokens = await this.tokenService.issueForLogin(user);
    return { user: this.usersService.toProfile(user), tokens };
  }

  async login(payload: LoginPayload): Promise<AuthResult> {
    const user = await this.usersService.findByEmail(payload.email);
    if (!user) {
      await this.passwordService.verifyAgainstDummy(payload.password);
      throw createRpcError(HttpStatus.UNAUTHORIZED, INVALID_CREDENTIALS_MESSAGE);
    }
    const isPasswordValid = await this.passwordService.verify(user.passwordHash, payload.password);
    if (!isPasswordValid) {
      throw createRpcError(HttpStatus.UNAUTHORIZED, INVALID_CREDENTIALS_MESSAGE);
    }
    const tokens = await this.tokenService.issueForLogin(user);
    return { user: this.usersService.toProfile(user), tokens };
  }

  async refresh(payload: RefreshPayload): Promise<AuthResult> {
    const { user, tokens } = await this.tokenService.rotate(payload.refreshToken);
    return { user: this.usersService.toProfile(user), tokens };
  }

  async logout(meta: MessageMeta, payload: LogoutPayload): Promise<null> {
    const userId = requireUserId(meta);
    await this.tokenService.revoke(payload.refreshToken, userId);
    return null;
  }

  async getProfile(meta: MessageMeta): Promise<UserProfile> {
    return this.usersService.getProfile(requireUserId(meta));
  }

  async updateProfile(meta: MessageMeta, payload: UpdateProfilePayload): Promise<UserProfile> {
    return this.usersService.updateProfile(requireUserId(meta), payload);
  }
}

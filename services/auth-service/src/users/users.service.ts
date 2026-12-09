import { HttpStatus, Injectable } from '@nestjs/common';
import { type UpdateProfilePayload, Role, type UserProfile } from '@visto/contracts';
import { createRpcError } from '../common/rpc-error.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const USER_NOT_FOUND_MESSAGE = 'Usuario no encontrado.';
const UNIQUE_CONSTRAINT_CODE = 'P2002';

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: this.normalizeEmail(email) } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async create(input: CreateUserInput): Promise<User | null> {
    try {
      return await this.prisma.user.create({
        data: {
          email: this.normalizeEmail(input.email),
          passwordHash: input.passwordHash,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          role: Role.CUSTOMER,
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        return null;
      }
      throw error;
    }
  }

  async getProfile(id: string): Promise<UserProfile> {
    const user = await this.findById(id);
    if (!user) {
      throw createRpcError(HttpStatus.NOT_FOUND, USER_NOT_FOUND_MESSAGE);
    }
    return this.toProfile(user);
  }

  async updateProfile(id: string, payload: UpdateProfilePayload): Promise<UserProfile> {
    const existing = await this.findById(id);
    if (!existing) {
      throw createRpcError(HttpStatus.NOT_FOUND, USER_NOT_FOUND_MESSAGE);
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        firstName: payload.firstName?.trim(),
        lastName: payload.lastName?.trim(),
      },
    });
    return this.toProfile(updated);
  }

  toProfile(user: User): UserProfile {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: Role[user.role],
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === UNIQUE_CONSTRAINT_CODE
    );
  }
}

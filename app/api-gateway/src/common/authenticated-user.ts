import type { Role } from '@visto/contracts';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthenticatedUser;
  }
}

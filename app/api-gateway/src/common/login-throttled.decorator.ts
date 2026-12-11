import { type ExecutionContext, SetMetadata } from '@nestjs/common';
import { LOGIN_THROTTLED_KEY } from './throttler.constants.js';

export const LoginThrottled = (): MethodDecorator => SetMetadata(LOGIN_THROTTLED_KEY, true);

export function isLoginThrottled(context: ExecutionContext): boolean {
  return Reflect.getMetadata(LOGIN_THROTTLED_KEY, context.getHandler()) === true;
}

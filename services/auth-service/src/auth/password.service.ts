import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$tMpEHi0VBkO+RnWE6A7b8A$Ma1byFkrnO97iJXBPBzFj9MXUBAA3eNPUkmgD+1RwEw';

@Injectable()
export class PasswordService {
  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  verify(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }

  async verifyAgainstDummy(password: string): Promise<void> {
    await argon2.verify(DUMMY_HASH, password);
  }
}

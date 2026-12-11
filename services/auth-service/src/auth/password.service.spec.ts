import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes with argon2id and verifies the password', async () => {
    const hash = await service.hash('correct-horse');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(service.verify(hash, 'correct-horse')).resolves.toBe(true);
    await expect(service.verify(hash, 'wrong')).resolves.toBe(false);
  });

  it('verifies against the dummy hash without throwing', async () => {
    await expect(service.verifyAgainstDummy('anything')).resolves.toBeUndefined();
  });
});

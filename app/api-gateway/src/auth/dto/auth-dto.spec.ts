import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from '../../users/dto/update-profile.dto.js';
import { LoginDto } from './login.dto.js';
import { LogoutDto } from './logout.dto.js';
import { RefreshDto } from './refresh.dto.js';
import { RegisterDto } from './register.dto.js';

const validRegister = {
  email: 'ana@example.com',
  password: 'secret123',
  firstName: ' Ana ',
  lastName: 'García',
};

async function errorFields<T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain));
  return errors.map((error) => error.property);
}

describe('RegisterDto', () => {
  it('accepts a valid body and trims names', async () => {
    const dto = plainToInstance(RegisterDto, validRegister);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.firstName).toBe('Ana');
  });

  it('rejects an invalid email', async () => {
    expect(await errorFields(RegisterDto, { ...validRegister, email: 'nope' })).toEqual(['email']);
  });

  it('rejects an email longer than 254 characters', async () => {
    const email = `${'a'.repeat(250)}@example.com`;
    expect(await errorFields(RegisterDto, { ...validRegister, email })).toEqual(['email']);
  });

  it('rejects short and long passwords', async () => {
    expect(await errorFields(RegisterDto, { ...validRegister, password: '1234567' })).toEqual([
      'password',
    ]);
    expect(await errorFields(RegisterDto, { ...validRegister, password: 'a'.repeat(129) })).toEqual(
      ['password'],
    );
  });

  it('rejects blank and too long names', async () => {
    expect(await errorFields(RegisterDto, { ...validRegister, firstName: '   ' })).toEqual([
      'firstName',
    ]);
    expect(await errorFields(RegisterDto, { ...validRegister, lastName: 'a'.repeat(101) })).toEqual(
      ['lastName'],
    );
  });
});

describe('LoginDto', () => {
  it('accepts a short password', async () => {
    expect(await errorFields(LoginDto, { email: 'a@b.co', password: 'x' })).toEqual([]);
  });

  it('rejects an empty password and invalid email', async () => {
    expect(await errorFields(LoginDto, { email: 'bad', password: '' })).toEqual([
      'email',
      'password',
    ]);
  });
});

describe.each([
  ['RefreshDto', RefreshDto],
  ['LogoutDto', LogoutDto],
])('%s', (_name, cls) => {
  it('accepts a token', async () => {
    expect(await errorFields(cls, { refreshToken: 'abc' })).toEqual([]);
  });

  it('rejects empty, missing and oversized tokens', async () => {
    expect(await errorFields(cls, { refreshToken: '' })).toEqual(['refreshToken']);
    expect(await errorFields(cls, {})).toEqual(['refreshToken']);
    expect(await errorFields(cls, { refreshToken: 'a'.repeat(513) })).toEqual(['refreshToken']);
  });
});

describe('UpdateProfileDto', () => {
  it('accepts a single field and trims it', async () => {
    const dto = plainToInstance(UpdateProfileDto, { lastName: '  Pérez ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.lastName).toBe('Pérez');
  });

  it('accepts an empty object (handled by the pipe)', async () => {
    expect(await errorFields(UpdateProfileDto, {})).toEqual([]);
  });

  it('rejects blank and too long values', async () => {
    expect(await errorFields(UpdateProfileDto, { firstName: '  ' })).toEqual(['firstName']);
    expect(await errorFields(UpdateProfileDto, { lastName: 'a'.repeat(101) })).toEqual([
      'lastName',
    ]);
  });
});

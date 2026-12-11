import { api, bearer } from './support/api';
import { buildEmail, requestAdminToken, registerCustomer } from './support/auth';
import { CUSTOMER_PASSWORD } from './support/env';

interface AuthBody {
  tokens: { accessToken: string; refreshToken: string };
}

describe('auth', () => {
  it('registers a customer and returns tokens', async () => {
    const response = await api()
      .post('/auth/register')
      .send({
        email: buildEmail('register'),
        password: CUSTOMER_PASSWORD,
        firstName: 'E2E',
        lastName: 'register',
      })
      .expect(201);
    const body = response.body as AuthBody;
    expect(typeof body.tokens.accessToken).toBe('string');
  });

  it('logs in a registered customer', async () => {
    const customer = await registerCustomer('login');
    const response = await api()
      .post('/auth/login')
      .send({ email: customer.email, password: customer.password })
      .expect(200);
    expect(typeof (response.body as AuthBody).tokens.accessToken).toBe('string');
  });

  it('rejects a wrong password with 401', async () => {
    const customer = await registerCustomer('wrong-password');
    await api()
      .post('/auth/login')
      .send({ email: customer.email, password: 'not-the-password-1' })
      .expect(401);
  });

  it('logs in the seeded admin', async () => {
    const token = await requestAdminToken();
    expect(token.length).toBeGreaterThan(0);
  });

  it('rejects requests without a token with 401', async () => {
    await api().get('/cart').expect(401);
  });

  it('rejects an invalid token with 401', async () => {
    await api().get('/cart').set('authorization', bearer('not-a-jwt')).expect(401);
  });
});

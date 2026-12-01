import crypto from 'crypto';
import { sendEmail } from '../../src/config/email';
import { api, bearer, createUser, createWorld, PASSWORD, prisma, resetDb, World } from '../helpers/fixtures';

const sendEmailMock = sendEmail as jest.MockedFunction<typeof sendEmail>;
let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
  sendEmailMock.mockClear();
});

const login = (email: string, password: string) =>
  api().post('/api/v1/auth/login').send({ email, password });

describe('POST /auth/register', () => {
  const valid = { email: 'new.person@example.com', password: 'longenough1', firstName: 'New', lastName: 'Person' };

  it('creates a MEMBER without a church and returns a working token', async () => {
    const res = await api().post('/api/v1/auth/register').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({ email: valid.email, role: 'MEMBER', churchId: null, isActive: true });
    expect(res.body.data.user.password).toBeUndefined();

    const profile = await api().get('/api/v1/auth/profile').set('Authorization', `Bearer ${res.body.data.token}`);
    expect(profile.status).toBe(200);
    expect(profile.body.data.email).toBe(valid.email);
  });

  it('stores a bcrypt hash, never the plain password', async () => {
    await api().post('/api/v1/auth/register').send(valid);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: valid.email } });
    expect(user.password).not.toBe(valid.password);
    expect(user.password).toMatch(/^\$2[aby]\$/);
  });

  it('ignores a role sent by the client', async () => {
    const res = await api().post('/api/v1/auth/register').send({ ...valid, role: 'SUPER_ADMIN' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('MEMBER');
  });

  it('rejects an email that is already registered', async () => {
    const res = await api().post('/api/v1/auth/register').send({ ...valid, email: w.memberA.email });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Email already registered');
  });

  it.each([
    ['invalid email', { email: 'not-an-email' }, 'email'],
    ['password shorter than 8', { password: 'short' }, 'password'],
    ['missing first name', { firstName: '' }, 'firstName'],
    ['missing last name', { lastName: '' }, 'lastName'],
  ])('validates input: %s', async (_label, override, field) => {
    const res = await api().post('/api/v1/auth/register').send({ ...valid, ...override });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    expect(res.body.errors.map((e: { field: string }) => e.field)).toContain(field);
  });

  it('[#1] ignores a churchId sent by the client: new users start without a church', async () => {
    const res = await api().post('/api/v1/auth/register').send({ ...valid, churchId: w.churchA.id });
    expect(res.status).toBe(201);
    expect(res.body.data.user.churchId).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: valid.email } });
    expect(user.churchId).toBeNull();
  });
});

describe('POST /auth/login', () => {
  it('logs in with correct credentials and returns user + token (no password)', async () => {
    const res = await login(w.memberA.email, PASSWORD);
    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.id).toBe(w.memberA.id);
    expect(res.body.data.user.password).toBeUndefined();
  });

  it('records the last login time', async () => {
    await login(w.memberA.email, PASSWORD);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } });
    expect(user.lastLoginAt).not.toBeNull();
  });

  it('includes the church in the login response for church members', async () => {
    const res = await login(w.adminA.email, PASSWORD);
    expect(res.body.data.user.church).toMatchObject({ id: w.churchA.id, name: 'Church A' });
  });

  it('rejects a wrong password with a generic message', async () => {
    const res = await login(w.memberA.email, 'wrong-password');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid credentials');
  });

  it('rejects an unknown email with the same generic message', async () => {
    const res = await login('nobody@example.com', PASSWORD);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid credentials');
  });

  it('rejects a deactivated user', async () => {
    await prisma.user.update({ where: { id: w.memberA.id }, data: { isActive: false } });
    const res = await login(w.memberA.email, PASSWORD);
    expect(res.status).toBe(401);
  });

  it('validates the body', async () => {
    const res = await api().post('/api/v1/auth/login').send({ email: 'bad' });
    expect(res.status).toBe(400);
  });
});

describe('GET /auth/profile', () => {
  it('returns the current user with their church and without the password', async () => {
    const res = await api().get('/api/v1/auth/profile').set(bearer(w.adminA));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: w.adminA.id, role: 'CHURCH_ADMIN', churchId: w.churchA.id });
    expect(res.body.data.church.id).toBe(w.churchA.id);
    expect(res.body.data.password).toBeUndefined();
  });

  it('returns church: null for a user without a church', async () => {
    const res = await api().get('/api/v1/auth/profile').set(bearer(w.unassigned));
    expect(res.status).toBe(200);
    expect(res.body.data.church).toBeNull();
  });
});

describe('POST /auth/change-password', () => {
  it('changes the password when the old one is correct', async () => {
    const res = await api()
      .post('/api/v1/auth/change-password')
      .set(bearer(w.memberA))
      .send({ oldPassword: PASSWORD, newPassword: 'brand-new-pass' });
    expect(res.status).toBe(200);
    expect((await login(w.memberA.email, 'brand-new-pass')).status).toBe(200);
    expect((await login(w.memberA.email, PASSWORD)).status).toBe(401);
  });

  it('rejects a wrong old password', async () => {
    const res = await api()
      .post('/api/v1/auth/change-password')
      .set(bearer(w.memberA))
      .send({ oldPassword: 'wrong-pass', newPassword: 'brand-new-pass' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Current password is incorrect');
  });

  it('rejects a new password shorter than 8 characters', async () => {
    const res = await api()
      .post('/api/v1/auth/change-password')
      .set(bearer(w.memberA))
      .send({ oldPassword: PASSWORD, newPassword: 'short' });
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await api().post('/api/v1/auth/change-password').send({ oldPassword: 'a', newPassword: 'bbbbbbbb' });
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/logout', () => {
  it('responds with success', async () => {
    const res = await api().post('/api/v1/auth/logout').set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  // The tests run without Redis, so this also requires revocation to work when
  // Redis isn't configured (as on the current Render setup).
  it('[#4] the token stops working after logout', async () => {
    const res = await login(w.memberA.email, PASSWORD);
    const token = res.body.data.token;
    const auth = { Authorization: `Bearer ${token}` };
    expect((await api().get('/api/v1/auth/profile').set(auth)).status).toBe(200);

    expect((await api().post('/api/v1/auth/logout').set(auth)).status).toBe(200);
    expect((await api().get('/api/v1/auth/profile').set(auth)).status).toBe(401);
  });
});

describe('password reset', () => {
  const lastResetToken = () => {
    const [, , html] = sendEmailMock.mock.calls.at(-1)!;
    const match = html.match(/reset-password\?token=([a-f0-9]+)/);
    return match![1];
  };

  it('always answers with the same message and sends no email for an unknown address', async () => {
    const res = await api().post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/If an account exists/);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('emails a reset link to FRONTEND_URL and stores only a hash of the token', async () => {
    const res = await api().post('/api/v1/auth/forgot-password').send({ email: w.memberA.email });
    expect(res.status).toBe(200);
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const [to, , html] = sendEmailMock.mock.calls[0];
    expect(to).toBe(w.memberA.email);
    expect(html).toContain('http://frontend.test/reset-password?token=');

    const token = lastResetToken();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } });
    expect(user.resetPasswordToken).toBe(crypto.createHash('sha256').update(token).digest('hex'));
    expect(user.resetPasswordToken).not.toBe(token);
    const minutesLeft = (user.resetPasswordExpires!.getTime() - Date.now()) / 60000;
    expect(minutesLeft).toBeGreaterThan(55);
    expect(minutesLeft).toBeLessThanOrEqual(60);
  });

  it('resets the password with the emailed token, and the token works only once', async () => {
    await api().post('/api/v1/auth/forgot-password').send({ email: w.memberA.email });
    const token = lastResetToken();

    const res = await api().post('/api/v1/auth/reset-password').send({ token, newPassword: 'after-reset-1' });
    expect(res.status).toBe(200);
    expect((await login(w.memberA.email, 'after-reset-1')).status).toBe(200);

    const again = await api().post('/api/v1/auth/reset-password').send({ token, newPassword: 'after-reset-2' });
    expect(again.status).toBe(400);
    expect(again.body.error).toBe('Invalid or expired reset token');
  });

  it('rejects an expired token', async () => {
    await api().post('/api/v1/auth/forgot-password').send({ email: w.memberA.email });
    const token = lastResetToken();
    await prisma.user.update({
      where: { id: w.memberA.id },
      data: { resetPasswordExpires: new Date(Date.now() - 1000) },
    });
    const res = await api().post('/api/v1/auth/reset-password').send({ token, newPassword: 'after-reset-1' });
    expect(res.status).toBe(400);
  });

  it('rejects an unknown token', async () => {
    const res = await api().post('/api/v1/auth/reset-password').send({ token: 'abc123', newPassword: 'after-reset-1' });
    expect(res.status).toBe(400);
  });

  it('validates the new password length', async () => {
    const res = await api().post('/api/v1/auth/reset-password').send({ token: 'abc', newPassword: 'short' });
    expect(res.status).toBe(400);
  });
});

describe('GET /auth/google (start of Google sign-in)', () => {
  const decodeState = (location: string) => {
    const state = new URL(location).searchParams.get('state')!;
    return JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
  };

  it('redirects web users to Google with the API callback URL', async () => {
    const res = await api().get('/api/v1/auth/google');
    expect(res.status).toBe(302);
    const location = new URL(res.headers.location);
    expect(location.hostname).toBe('accounts.google.com');
    expect(location.searchParams.get('redirect_uri')).toBe('http://api.test/api/v1/auth/google/callback');
    expect(decodeState(res.headers.location)).toEqual({ source: 'web', redirectUri: '' });
  });

  it('carries the mobile redirect through the OAuth state', async () => {
    const res = await api()
      .get('/api/v1/auth/google')
      .query({ source: 'mobile', redirect_uri: 'churchconnect://auth/callback' });
    expect(res.status).toBe(302);
    expect(decodeState(res.headers.location)).toEqual({
      source: 'mobile',
      redirectUri: 'churchconnect://auth/callback',
    });
  });

  it.each(['https://evil.example/steal', 'javascript:alert(1)', '//evil.example', 'exp://192.168.0.10:8081/--/auth/callback'])(
    'refuses a mobile redirect_uri outside the allowed schemes: %s',
    async (redirectUri) => {
      const res = await api().get('/api/v1/auth/google').query({ source: 'mobile', redirect_uri: redirectUri });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid redirect_uri');
    }
  );

  it('allows mobile sign-in without a redirect_uri (falls back to the default)', async () => {
    const res = await api().get('/api/v1/auth/google').query({ source: 'mobile' });
    expect(res.status).toBe(302);
  });
});

describe('users created by createUser fixture', () => {
  // Guards the fixtures themselves, so a broken fixture fails loudly here.
  it('can log in with the shared test password', async () => {
    const u = await createUser({ email: 'fixture-check@example.com' });
    expect((await login(u.email, PASSWORD)).status).toBe(200);
  });
});

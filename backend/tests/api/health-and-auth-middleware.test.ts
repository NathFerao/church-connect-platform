import jwt from 'jsonwebtoken';
import { api, bearer, createWorld, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeAll(async () => {
  await resetDb();
  w = await createWorld();
});

describe('GET /health', () => {
  it('responds healthy without authentication', async () => {
    const res = await api().get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(typeof res.body.uptime).toBe('number');
  });
});

describe('unknown routes', () => {
  it('return 404 with the standard error shape', async () => {
    const res = await api().get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false });
    expect(res.body.error).toContain('/api/v1/does-not-exist');
  });
});

describe('authentication middleware', () => {
  const protectedUrl = '/api/v1/auth/profile';

  it('rejects requests without a token', async () => {
    const res = await api().get(protectedUrl);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, error: 'No token provided' });
  });

  it('rejects a malformed token', async () => {
    const res = await api().get(protectedUrl).set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid token');
  });

  it('rejects a token signed with a different secret', async () => {
    const forged = jwt.sign({ userId: w.memberA.id }, 'some-other-secret');
    const res = await api().get(protectedUrl).set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const expired = jwt.sign({ userId: w.memberA.id }, process.env.JWT_SECRET as string, {
      expiresIn: -10,
    });
    const res = await api().get(protectedUrl).set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a valid token for a deactivated user', async () => {
    const headers = bearer(w.memberA2);
    await prisma.user.update({ where: { id: w.memberA2.id }, data: { isActive: false } });
    const res = await api().get(protectedUrl).set(headers);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid token or inactive user');
  });

  it('rejects a valid token for a user that no longer exists', async () => {
    const ghost = { ...w.memberB, id: '00000000-0000-4000-8000-000000000001' };
    const res = await api().get(protectedUrl).set(bearer(ghost));
    expect(res.status).toBe(401);
  });

  it('accepts a valid token and loads the user from the database', async () => {
    const res = await api().get(protectedUrl).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(w.memberA.id);
  });

  it('uses the role from the database, not from the token', async () => {
    // A member who edits their token's role claim gains nothing.
    const tampered = jwt.sign(
      { userId: w.memberA.id, email: w.memberA.email, churchId: w.churchA.id, role: 'CHURCH_ADMIN' },
      process.env.JWT_SECRET as string
    );
    const res = await api()
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${tampered}`)
      .send({ title: 'x', content: 'y' });
    expect(res.status).toBe(403);
  });
});

describe('church requirement', () => {
  it('blocks users without a church from church-scoped routes', async () => {
    for (const url of ['/api/v1/announcements', '/api/v1/prayers', '/api/v1/testimonies', '/api/v1/events']) {
      const res = await api().get(url).set(bearer(w.unassigned));
      expect({ url, status: res.status }).toEqual({ url, status: 403 });
    }
  });
});

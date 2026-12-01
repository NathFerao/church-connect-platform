import { api, bearer, createUser, createWorld, PASSWORD, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/users';
const login = (email: string, password = PASSWORD) => api().post('/api/v1/auth/login').send({ email, password });

describe('own profile', () => {
  it('GET /users/profile returns the user without the password', async () => {
    const res = await api().get(`${URL}/profile`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(w.memberA.id);
    expect(res.body.data.password).toBeUndefined();
  });

  it('PUT /users/profile updates allowed fields only', async () => {
    const res = await api()
      .put(`${URL}/profile`)
      .set(bearer(w.memberA))
      .send({ firstName: 'Ann', lastName: 'Lee', phone: '123', bio: 'Hello', role: 'CHURCH_ADMIN', churchId: w.churchB.id });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ firstName: 'Ann', lastName: 'Lee', phone: '123', bio: 'Hello' });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } });
    expect(user.role).toBe('MEMBER');
    expect(user.churchId).toBe(w.churchA.id);
  });

  it('changes the password only with the correct current password', async () => {
    const missing = await api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ newPassword: 'new-password-1' });
    expect(missing.status).toBe(400);

    const wrong = await api()
      .put(`${URL}/profile`)
      .set(bearer(w.memberA))
      .send({ currentPassword: 'nope', newPassword: 'new-password-1' });
    expect(wrong.status).toBe(400);
    expect((await login(w.memberA.email)).status).toBe(200);

    const ok = await api()
      .put(`${URL}/profile`)
      .set(bearer(w.memberA))
      .send({ currentPassword: PASSWORD, newPassword: 'new-password-1' });
    expect(ok.status).toBe(200);
    expect((await login(w.memberA.email, 'new-password-1')).status).toBe(200);
  });

  it('validates fields', async () => {
    expect((await api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ email: 'bad' })).status).toBe(400);
    expect((await api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ firstName: '  ' })).status).toBe(400);
  });

  it('[#16] changing your email to one another user already has returns 409', async () => {
    const res = await api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ email: w.memberA2.email });
    expect(res.status).toBe(409);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } })).email).toBe(w.memberA.email);
  });
});

describe('GET /users/church-members', () => {
  it('lists only members of the caller’s church, without sensitive fields', async () => {
    const res = await api().get(`${URL}/church-members?limit=100`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    const emails = res.body.data.data.map((u: { email: string }) => u.email);
    expect(emails).toHaveLength(7);
    expect(emails).toContain(w.adminA.email);
    expect(emails).not.toContain(w.memberB.email);
    for (const u of res.body.data.data) {
      expect(Object.keys(u).sort()).toEqual(
        ['avatarUrl', 'createdAt', 'email', 'firstName', 'id', 'isActive', 'lastName', 'phone', 'role'].sort()
      );
    }
    expect(res.body.data.pagination).toMatchObject({ total: 7 });
  });

  it('a user without a church gets 403', async () => {
    expect((await api().get(`${URL}/church-members`).set(bearer(w.unassigned))).status).toBe(403);
  });
});

describe('POST /users/create-member', () => {
  const body = { firstName: 'New', lastName: 'Member', email: 'created@a.test', password: 'longenough1', role: 'LEADER' };

  it('a church admin creates a member in their own church who can log in', async () => {
    const res = await api().post(`${URL}/create-member`).set(bearer(w.adminA)).send(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: body.email, role: 'LEADER', churchId: w.churchA.id });
    expect(res.body.data.password).toBeUndefined();
    expect((await login(body.email, body.password)).status).toBe(200);
  });

  it('defaults the role to MEMBER', async () => {
    const res = await api().post(`${URL}/create-member`).set(bearer(w.adminA)).send({ ...body, role: undefined });
    expect(res.body.data.role).toBe('MEMBER');
  });

  it('refuses a duplicate email', async () => {
    expect((await api().post(`${URL}/create-member`).set(bearer(w.adminA)).send({ ...body, email: w.memberB.email })).status).toBe(409);
  });

  it('cannot create a SUPER_ADMIN', async () => {
    expect((await api().post(`${URL}/create-member`).set(bearer(w.adminA)).send({ ...body, role: 'SUPER_ADMIN' })).status).toBe(400);
  });

  it.each(['pastorA', 'leaderA', 'memberA'] as const)('%s cannot create members', async (who) => {
    expect((await api().post(`${URL}/create-member`).set(bearer(w[who])).send(body)).status).toBe(403);
  });
});

describe('PATCH /users/:id/status', () => {
  it('an admin can deactivate a member, who then cannot log in or use their token', async () => {
    const res = await api().patch(`${URL}/${w.memberA.id}/status`).set(bearer(w.adminA)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
    expect((await login(w.memberA.email)).status).toBe(401);
    expect((await api().get('/api/v1/auth/profile').set(bearer(w.memberA))).status).toBe(401);

    await api().patch(`${URL}/${w.memberA.id}/status`).set(bearer(w.adminA)).send({ isActive: true });
    expect((await login(w.memberA.email)).status).toBe(200);
  });

  // [#7] A church must always keep at least one active CHURCH_ADMIN.
  const promoteToAdmin = (userId: string) =>
    prisma.user.update({ where: { id: userId }, data: { role: 'CHURCH_ADMIN' } });

  it('[#7] the only admin cannot deactivate themselves', async () => {
    expect((await api().patch(`${URL}/${w.adminA.id}/status`).set(bearer(w.adminA)).send({ isActive: false })).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.adminA.id } })).isActive).toBe(true);
  });

  it('[#7] an admin can deactivate themselves when another active admin exists', async () => {
    await promoteToAdmin(w.pastorA.id);
    const res = await api().patch(`${URL}/${w.adminA.id}/status`).set(bearer(w.adminA)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.adminA.id } })).isActive).toBe(false);
  });

  it('[#7] an admin cannot deactivate themselves when the only other admin is inactive', async () => {
    await prisma.user.update({ where: { id: w.pastorA.id }, data: { role: 'CHURCH_ADMIN', isActive: false } });
    expect((await api().patch(`${URL}/${w.adminA.id}/status`).set(bearer(w.adminA)).send({ isActive: false })).status).toBe(403);
  });

  it('[#7] an admin can deactivate another admin when they themselves remain', async () => {
    await promoteToAdmin(w.pastorA.id);
    expect((await api().patch(`${URL}/${w.pastorA.id}/status`).set(bearer(w.adminA)).send({ isActive: false })).status).toBe(200);
  });

  it('an admin cannot change users in another church', async () => {
    expect((await api().patch(`${URL}/${w.memberB.id}/status`).set(bearer(w.adminA)).send({ isActive: false })).status).toBe(403);
  });

  it('non-admins cannot change status', async () => {
    expect((await api().patch(`${URL}/${w.memberA2.id}/status`).set(bearer(w.pastorA)).send({ isActive: false })).status).toBe(403);
  });

  it('requires a boolean isActive', async () => {
    expect((await api().patch(`${URL}/${w.memberA.id}/status`).set(bearer(w.adminA)).send({ isActive: 'no' })).status).toBe(400);
  });
});

describe('PATCH /users/:id/role', () => {
  it('an admin can change a member’s role', async () => {
    const res = await api().patch(`${URL}/${w.memberA.id}/role`).set(bearer(w.adminA)).send({ role: 'PASTOR' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('PASTOR');
  });

  it('cannot remove the last church admin', async () => {
    const res = await api().patch(`${URL}/${w.adminA.id}/role`).set(bearer(w.adminA)).send({ role: 'MEMBER' });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/last church admin/);
  });

  it('can demote an admin when another admin remains', async () => {
    await api().patch(`${URL}/${w.pastorA.id}/role`).set(bearer(w.adminA)).send({ role: 'CHURCH_ADMIN' });
    const res = await api().patch(`${URL}/${w.adminA.id}/role`).set(bearer(w.pastorA)).send({ role: 'MEMBER' });
    expect(res.status).toBe(200);
  });

  it('[#7] an admin can demote themselves when another active admin exists', async () => {
    await prisma.user.update({ where: { id: w.pastorA.id }, data: { role: 'CHURCH_ADMIN' } });
    const res = await api().patch(`${URL}/${w.adminA.id}/role`).set(bearer(w.adminA)).send({ role: 'PASTOR' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('PASTOR');
  });

  it('[#7] an admin cannot demote themselves when the only other admin is inactive', async () => {
    await prisma.user.update({ where: { id: w.pastorA.id }, data: { role: 'CHURCH_ADMIN', isActive: false } });
    const res = await api().patch(`${URL}/${w.adminA.id}/role`).set(bearer(w.adminA)).send({ role: 'MEMBER' });
    expect(res.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.adminA.id } })).role).toBe('CHURCH_ADMIN');
  });

  it('cannot change roles in another church', async () => {
    expect((await api().patch(`${URL}/${w.memberB.id}/role`).set(bearer(w.adminA)).send({ role: 'LEADER' })).status).toBe(403);
  });

  it('cannot grant SUPER_ADMIN', async () => {
    expect((await api().patch(`${URL}/${w.memberA.id}/role`).set(bearer(w.adminA)).send({ role: 'SUPER_ADMIN' })).status).toBe(400);
  });

  it('non-admins cannot change roles', async () => {
    expect((await api().patch(`${URL}/${w.memberA2.id}/role`).set(bearer(w.memberA)).send({ role: 'LEADER' })).status).toBe(403);
  });

  it('[#6] a church admin can change the role of a SUPER_ADMIN who belongs to their church (intended)', async () => {
    const res = await api().patch(`${URL}/${w.superAdmin.id}/role`).set(bearer(w.adminA)).send({ role: 'MEMBER' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('MEMBER');
  });
});

describe('POST /users/assign-to-church', () => {
  it('assigns a user without a church to the admin’s church with the chosen role', async () => {
    const res = await api()
      .post(`${URL}/assign-to-church`)
      .set(bearer(w.adminA))
      .send({ email: w.unassigned.email, role: 'LEADER' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ churchId: w.churchA.id, role: 'LEADER' });

    // The user now gets into church-scoped routes.
    expect((await api().get('/api/v1/announcements').set(bearer(w.unassigned))).status).toBe(200);
  });

  it('keeps the email exactly as typed (no Gmail dot/case normalisation)', async () => {
    const dotted = await createUser({ email: 'First.Last@gmail.com', churchId: null });
    const res = await api().post(`${URL}/assign-to-church`).set(bearer(w.adminA)).send({ email: 'First.Last@gmail.com' });
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(dotted.id);
    expect(res.body.data.role).toBe('MEMBER');
  });

  it('refuses a user who already belongs to a church', async () => {
    expect((await api().post(`${URL}/assign-to-church`).set(bearer(w.adminA)).send({ email: w.memberB.email })).status).toBe(409);
  });

  it('returns 404 for an unknown email', async () => {
    expect((await api().post(`${URL}/assign-to-church`).set(bearer(w.adminA)).send({ email: 'ghost@x.test' })).status).toBe(404);
  });

  it('rejects an invalid role', async () => {
    const res = await api()
      .post(`${URL}/assign-to-church`)
      .set(bearer(w.adminA))
      .send({ email: w.unassigned.email, role: 'SUPER_ADMIN' });
    expect(res.status).toBe(400);
  });

  it.each(['pastorA', 'memberA'] as const)('%s cannot assign users', async (who) => {
    expect((await api().post(`${URL}/assign-to-church`).set(bearer(w[who])).send({ email: w.unassigned.email })).status).toBe(403);
  });
});

describe('GET /users/unassigned', () => {
  it('the super admin sees active users without a church', async () => {
    await createUser({ email: 'inactive@x.test', churchId: null, isActive: false });
    const res = await api().get(`${URL}/unassigned`).set(bearer(w.superAdmin));
    expect(res.status).toBe(200);
    expect(res.body.data.map((u: { email: string }) => u.email)).toEqual([w.unassigned.email]);
    expect(res.body.data[0].password).toBeUndefined();
  });

  it('a church admin cannot list them', async () => {
    expect((await api().get(`${URL}/unassigned`).set(bearer(w.adminA))).status).toBe(403);
  });
});

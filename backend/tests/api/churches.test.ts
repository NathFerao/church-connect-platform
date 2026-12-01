import { api, bearer, createWorld, NON_EXISTENT_ID, PASSWORD, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/churches';

describe('POST /churches/register', () => {
  const valid = {
    name: 'New Hope Chapel',
    city: 'Springfield',
    adminEmail: 'pastor@newhope.test',
    adminPassword: 'longenough1',
    adminFirstName: 'Pat',
    adminLastName: 'Smith',
  };
  // [#2] Only the super admin creates churches.
  const register = (body: Record<string, unknown>) =>
    api().post(`${URL}/register`).set(bearer(w.superAdmin)).send(body);

  it('the super admin creates a church with a slug, default colours and a CHURCH_ADMIN who can log in', async () => {
    const res = await register(valid);
    expect(res.status).toBe(201);
    expect(res.body.data.church).toMatchObject({
      name: 'New Hope Chapel',
      slug: 'new-hope-chapel',
      city: 'Springfield',
      primaryColor: '#4F46E5',
      secondaryColor: '#10B981',
    });
    expect(res.body.data.admin).toMatchObject({
      email: valid.adminEmail,
      role: 'CHURCH_ADMIN',
      churchId: res.body.data.church.id,
    });

    const login = await api().post('/api/v1/auth/login').send({ email: valid.adminEmail, password: valid.adminPassword });
    expect(login.status).toBe(200);
  });

  it('[#2] refuses requests without a login', async () => {
    const res = await api().post(`${URL}/register`).send(valid);
    expect(res.status).toBe(401);
    expect(await prisma.church.count()).toBe(2);
  });

  it.each(['adminA', 'pastorA', 'memberA', 'unassigned'] as const)('[#2] %s cannot create a church', async (who) => {
    const res = await api().post(`${URL}/register`).set(bearer(w[who])).send(valid);
    expect(res.status).toBe(403);
    expect(await prisma.church.count()).toBe(2);
  });

  it('[#3] never returns the admin’s password hash', async () => {
    const res = await register(valid);
    expect(res.status).toBe(201);
    expect(res.body.data.admin.password).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/$2[aby]$/);
  });

  it('refuses a name that produces an existing slug', async () => {
    const res = await register({ ...valid, name: 'Church A' });
    expect(res.status).toBe(409);
  });

  it('refuses an admin email that is already in use, and creates nothing', async () => {
    const res = await register({ ...valid, adminEmail: w.memberA.email });
    expect(res.status).toBe(409);
    expect(await prisma.church.count()).toBe(2);
  });

  it.each([
    ['missing name', { name: '' }],
    ['invalid admin email', { adminEmail: 'nope' }],
    ['short admin password', { adminPassword: 'short' }],
    ['missing admin first name', { adminFirstName: '' }],
  ])('validates input: %s', async (_label, override) => {
    expect((await register({ ...valid, ...override })).status).toBe(400);
  });
});

describe('church settings (current user’s church)', () => {
  it('any member can read their church settings', async () => {
    const res = await api().get(`${URL}/settings`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: w.churchA.id, name: 'Church A' });
  });

  it('a user without a church gets 404', async () => {
    expect((await api().get(`${URL}/settings`).set(bearer(w.unassigned))).status).toBe(404);
  });

  it('the church admin can update branding', async () => {
    const res = await api()
      .put(`${URL}/settings`)
      .set(bearer(w.adminA))
      .send({ primaryColor: '#112233', secondaryColor: '#abcdef', logoUrl: '/uploads/logos/x.png', description: 'Hi' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ primaryColor: '#112233', secondaryColor: '#abcdef', logoUrl: '/uploads/logos/x.png' });

    // Members see the new branding on their next profile load.
    const profile = await api().get('/api/v1/auth/profile').set(bearer(w.memberA));
    expect(profile.body.data.church.primaryColor).toBe('#112233');
  });

  it('only changes the admin’s own church', async () => {
    await api().put(`${URL}/settings`).set(bearer(w.adminA)).send({ primaryColor: '#112233' });
    const b = await prisma.church.findUniqueOrThrow({ where: { id: w.churchB.id } });
    expect(b.primaryColor).toBe('#4F46E5');
  });

  it('renaming the church regenerates its slug', async () => {
    const res = await api().put(`${URL}/settings`).set(bearer(w.adminA)).send({ name: 'Grace Fellowship' });
    expect(res.body.data).toMatchObject({ name: 'Grace Fellowship', slug: 'grace-fellowship' });
  });

  it('refuses a name already used by another church', async () => {
    const res = await api().put(`${URL}/settings`).set(bearer(w.adminA)).send({ name: 'Church B' });
    expect(res.status).toBe(409);
  });

  it.each(['red', '#12345', '#GGGGGG'])('rejects an invalid colour: %s', async (colour) => {
    expect((await api().put(`${URL}/settings`).set(bearer(w.adminA)).send({ primaryColor: colour })).status).toBe(400);
  });

  it.each(['pastorA', 'leaderA', 'memberA'] as const)('%s cannot update settings', async (who) => {
    expect((await api().put(`${URL}/settings`).set(bearer(w[who])).send({ description: 'x' })).status).toBe(403);
  });
});

describe('super admin church management', () => {
  it('lists all churches with member counts', async () => {
    const res = await api().get(URL).set(bearer(w.superAdmin));
    expect(res.status).toBe(200);
    const byName = Object.fromEntries(res.body.data.map((c: { name: string }) => [c.name, c]));
    expect(byName['Church A']._count.users).toBe(7);
    expect(byName['Church B']._count.users).toBe(2);
  });

  it('gets, updates and deletes a church by id', async () => {
    const get = await api().get(`${URL}/${w.churchB.id}`).set(bearer(w.superAdmin));
    expect(get.status).toBe(200);
    expect(get.body.data._count).toEqual({ users: 2, announcements: 0, prayerRequests: 0 });

    const put = await api().put(`${URL}/${w.churchB.id}`).set(bearer(w.superAdmin)).send({ city: 'Lisbon' });
    expect(put.status).toBe(200);
    expect(put.body.data.city).toBe('Lisbon');

    await prisma.announcement.create({ data: { title: 't', content: 'c', authorId: w.adminB.id, churchId: w.churchB.id } });
    const del = await api().delete(`${URL}/${w.churchB.id}`).set(bearer(w.superAdmin));
    expect(del.status).toBe(200);
    // Deleting a church deletes its users and content too.
    expect(await prisma.user.count({ where: { id: { in: [w.adminB.id, w.memberB.id] } } })).toBe(0);
    expect(await prisma.announcement.count()).toBe(0);
  });

  it('returns 404 for an unknown church', async () => {
    expect((await api().get(`${URL}/${NON_EXISTENT_ID}`).set(bearer(w.superAdmin))).status).toBe(404);
    expect((await api().delete(`${URL}/${NON_EXISTENT_ID}`).set(bearer(w.superAdmin))).status).toBe(404);
  });

  it.each(['adminA', 'memberA'] as const)('%s cannot use super admin endpoints', async (who) => {
    expect((await api().get(URL).set(bearer(w[who]))).status).toBe(403);
    expect((await api().get(`${URL}/${w.churchB.id}`).set(bearer(w[who]))).status).toBe(403);
    expect((await api().put(`${URL}/${w.churchB.id}`).set(bearer(w[who])).send({ city: 'x' })).status).toBe(403);
    expect((await api().delete(`${URL}/${w.churchB.id}`).set(bearer(w[who]))).status).toBe(403);
  });

  it('the seeded-style super admin can still log in after managing churches', async () => {
    const res = await api().post('/api/v1/auth/login').send({ email: w.superAdmin.email, password: PASSWORD });
    expect(res.status).toBe(200);
  });
});

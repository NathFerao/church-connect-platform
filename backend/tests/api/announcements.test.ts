import { User } from '@prisma/client';
import { api, bearer, createWorld, NON_EXISTENT_ID, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/announcements';

const createAnnouncement = (author: User, data: Record<string, unknown> = {}) =>
  prisma.announcement.create({
    data: {
      title: 'Title',
      content: 'Content',
      isPublished: true,
      authorId: author.id,
      churchId: author.churchId!,
      ...data,
    } as any,
  });

const listTitles = async (user: User, query = '?limit=100') => {
  const res = await api().get(`${URL}${query}`).set(bearer(user));
  expect(res.status).toBe(200);
  return res.body.data.data.map((a: { title: string }) => a.title).sort();
};

describe('POST /announcements', () => {
  it.each(['adminA', 'pastorA', 'leaderA'] as const)('%s can create an announcement', async (who) => {
    const res = await api()
      .post(URL)
      .set(bearer(w[who]))
      .send({ title: 'Sunday service', content: 'Starts at 10', priority: 'HIGH', isPublished: true });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      title: 'Sunday service',
      priority: 'HIGH',
      isPublished: true,
      authorId: w[who].id,
      churchId: w.churchA.id,
    });
  });

  it('a MEMBER cannot create an announcement', async () => {
    const res = await api().post(URL).set(bearer(w.memberA)).send({ title: 't', content: 'c' });
    expect(res.status).toBe(403);
  });

  it('always creates the announcement in the author’s own church', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ title: 't', content: 'c', churchId: w.churchB.id });
    expect(res.status).toBe(201);
    expect(res.body.data.churchId).toBe(w.churchA.id);
  });

  it('defaults to MEDIUM priority and unpublished', async () => {
    const res = await api().post(URL).set(bearer(w.adminA)).send({ title: 't', content: 'c' });
    expect(res.body.data).toMatchObject({ priority: 'MEDIUM', isPublished: false });
  });

  it.each([
    ['missing title', { content: 'c' }],
    ['missing content', { title: 't' }],
    ['invalid priority', { title: 't', content: 'c', priority: 'CRITICAL' }],
    ['non-boolean isPublished', { title: 't', content: 'c', isPublished: 'yes' }],
  ])('validates input: %s', async (_label, body) => {
    const res = await api().post(URL).set(bearer(w.adminA)).send(body);
    expect(res.status).toBe(400);
  });

  it('[#8] a SUPER_ADMIN cannot create announcements (they are not part of a church)', async () => {
    const res = await api().post(URL).set(bearer(w.superAdmin)).send({ title: 't', content: 'c' });
    expect(res.status).toBe(403);
  });
});

describe('GET /announcements', () => {
  beforeEach(async () => {
    const past = new Date(Date.now() - 86400000);
    const future = new Date(Date.now() + 86400000);
    await createAnnouncement(w.adminA, { title: 'published' });
    await createAnnouncement(w.adminA, { title: 'draft', isPublished: false });
    await createAnnouncement(w.adminA, { title: 'scheduled', publishAt: future });
    await createAnnouncement(w.adminA, { title: 'went-live', publishAt: past });
    await createAnnouncement(w.adminA, { title: 'expired', expiresAt: past });
    await createAnnouncement(w.adminA, { title: 'expires-later', expiresAt: future });
    await createAnnouncement(w.adminB, { title: 'other-church' });
  });

  it('members see only published, live, unexpired announcements from their church', async () => {
    expect(await listTitles(w.memberA)).toEqual(['expires-later', 'published', 'went-live']);
  });

  it('leaders see the same as members', async () => {
    expect(await listTitles(w.leaderA)).toEqual(['expires-later', 'published', 'went-live']);
  });

  it.each(['adminA', 'pastorA', 'superAdmin'] as const)('%s also sees drafts, scheduled and expired ones', async (who) => {
    expect(await listTitles(w[who])).toEqual([
      'draft',
      'expired',
      'expires-later',
      'published',
      'scheduled',
      'went-live',
    ]);
  });

  it('never shows another church’s announcements', async () => {
    expect(await listTitles(w.memberB)).toEqual(['other-church']);
  });

  it('returns the paginated shape with author details', async () => {
    const res = await api().get(`${URL}?limit=2&page=1`).set(bearer(w.adminA));
    expect(res.body.data.data).toHaveLength(2);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 2, total: 6, totalPages: 3 });
    expect(res.body.data.data[0].author).toEqual(
      expect.objectContaining({ id: w.adminA.id, firstName: 'Test' })
    );
    expect(res.body.data.data[0].author.email).toBeUndefined();
  });

  it('[#17] pagination.total for members counts only the announcements they can see', async () => {
    const res = await api().get(`${URL}?limit=100`).set(bearer(w.memberA));
    expect(res.body.data.data).toHaveLength(3);
    expect(res.body.data.pagination).toMatchObject({ total: 3, totalPages: 1 });
  });
});

describe('GET /announcements/:id', () => {
  it('returns an announcement from the user’s church', async () => {
    const a = await createAnnouncement(w.adminA);
    const res = await api().get(`${URL}/${a.id}`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(a.id);
  });

  it('refuses an announcement from another church', async () => {
    const a = await createAnnouncement(w.adminB);
    const res = await api().get(`${URL}/${a.id}`).set(bearer(w.memberA));
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id and 400 for a malformed one', async () => {
    expect((await api().get(`${URL}/${NON_EXISTENT_ID}`).set(bearer(w.memberA))).status).toBe(404);
    expect((await api().get(`${URL}/not-a-uuid`).set(bearer(w.memberA))).status).toBe(400);
  });
});

describe('PUT /announcements/:id', () => {
  it('the author can edit their announcement', async () => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api().put(`${URL}/${a.id}`).set(bearer(w.leaderA)).send({ title: 'Edited' });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Edited');
  });

  it.each(['adminA', 'pastorA', 'superAdmin'] as const)('%s can edit someone else’s announcement', async (who) => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api().put(`${URL}/${a.id}`).set(bearer(w[who])).send({ title: 'Edited' });
    expect(res.status).toBe(200);
  });

  it.each(['leaderA2', 'memberA'] as const)('%s cannot edit someone else’s announcement', async (who) => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api().put(`${URL}/${a.id}`).set(bearer(w[who])).send({ title: 'Edited' });
    expect(res.status).toBe(403);
  });

  it('an admin of another church cannot edit it', async () => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api().put(`${URL}/${a.id}`).set(bearer(w.adminB)).send({ title: 'Edited' });
    expect(res.status).toBe(403);
  });

  // [#5] Only content fields may be changed. The API may ignore the protected
  // fields or reject the request, but must never apply them.
  it('[#5] an update cannot move the announcement to another church or change its author', async () => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api()
      .put(`${URL}/${a.id}`)
      .set(bearer(w.adminA))
      .send({ title: 'Edited', churchId: w.churchB.id, authorId: w.adminB.id, id: '11111111-1111-4111-8111-111111111111' });
    expect(res.status).toBeLessThan(500);
    const after = await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } });
    expect(after.churchId).toBe(w.churchA.id);
    expect(after.authorId).toBe(w.leaderA.id);
  });

  it('[#5] an update with unknown fields does not cause a server error', async () => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api().put(`${URL}/${a.id}`).set(bearer(w.leaderA)).send({ title: 'Edited', notAField: 1 });
    expect(res.status).toBeLessThan(500);
  });
});

describe('DELETE /announcements/:id', () => {
  it('the author can delete their announcement', async () => {
    const a = await createAnnouncement(w.leaderA);
    const res = await api().delete(`${URL}/${a.id}`).set(bearer(w.leaderA));
    expect(res.status).toBe(200);
    expect(await prisma.announcement.findUnique({ where: { id: a.id } })).toBeNull();
  });

  it.each(['adminA', 'pastorA'] as const)('%s can delete someone else’s announcement', async (who) => {
    const a = await createAnnouncement(w.leaderA);
    expect((await api().delete(`${URL}/${a.id}`).set(bearer(w[who]))).status).toBe(200);
  });

  it.each(['leaderA2', 'memberA', 'adminB'] as const)('%s cannot delete it', async (who) => {
    const a = await createAnnouncement(w.leaderA);
    expect((await api().delete(`${URL}/${a.id}`).set(bearer(w[who]))).status).toBe(403);
    expect(await prisma.announcement.findUnique({ where: { id: a.id } })).not.toBeNull();
  });

  it('returns 404 for an unknown id', async () => {
    expect((await api().delete(`${URL}/${NON_EXISTENT_ID}`).set(bearer(w.adminA))).status).toBe(404);
  });
});

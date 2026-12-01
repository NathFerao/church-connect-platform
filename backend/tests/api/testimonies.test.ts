import { User } from '@prisma/client';
import { api, bearer, createWorld, NON_EXISTENT_ID, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/testimonies';

const createTestimony = (author: User, data: Record<string, unknown> = {}) =>
  prisma.testimony.create({
    data: {
      title: 'Testimony',
      content: 'Story',
      isPublished: true,
      authorId: author.id,
      churchId: author.churchId!,
      ...data,
    } as any,
  });

const titles = (res: { body: { data: { data: { title: string }[] } } }) =>
  res.body.data.data.map((t) => t.title).sort();

describe('POST /testimonies', () => {
  it('any church member can share a testimony', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.memberA))
      .send({ title: 'Healed', content: 'Story', category: 'HEALING', isPublished: true });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      title: 'Healed',
      category: 'HEALING',
      isPublished: true,
      isFeatured: false,
      authorId: w.memberA.id,
      churchId: w.churchA.id,
    });
  });

  it('[#5] a member cannot create an already-featured testimony', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.memberA))
      .send({ title: 't', content: 'c', isPublished: true, isFeatured: true });
    expect(res.status).toBeLessThan(500);
    expect(await prisma.testimony.count({ where: { isFeatured: true } })).toBe(0);
  });

  it('is unpublished unless isPublished is sent', async () => {
    const res = await api().post(URL).set(bearer(w.memberA)).send({ title: 't', content: 'c' });
    expect(res.body.data.isPublished).toBe(false);
  });

  it.each([
    ['missing title', { content: 'c' }],
    ['missing content', { title: 't' }],
    ['invalid category', { title: 't', content: 'c', category: 'LOTTERY' }],
  ])('validates input: %s', async (_label, body) => {
    expect((await api().post(URL).set(bearer(w.memberA)).send(body)).status).toBe(400);
  });
});

describe('GET /testimonies', () => {
  beforeEach(async () => {
    await createTestimony(w.memberA, { title: 'published' });
    await createTestimony(w.memberA, { title: 'unpublished', isPublished: false });
    await createTestimony(w.memberB, { title: 'church-b' });
  });

  it('members see only published testimonies from their church', async () => {
    const res = await api().get(URL).set(bearer(w.memberA2));
    expect(res.status).toBe(200);
    expect(titles(res)).toEqual(['published']);
    expect(res.body.data.pagination.total).toBe(1);
  });

  it.each(['adminA', 'pastorA'] as const)('%s also sees unpublished ones', async (who) => {
    const res = await api().get(URL).set(bearer(w[who]));
    expect(titles(res)).toEqual(['published', 'unpublished']);
  });

  it('[#10] authors also see their own unpublished testimonies, but nobody else’s', async () => {
    await createTestimony(w.memberA2, { title: 'someone-elses-draft', isPublished: false });
    const res = await api().get(URL).set(bearer(w.memberA));
    expect(titles(res)).toEqual(['published', 'unpublished']);
    expect(res.body.data.pagination.total).toBe(2);
  });
});

describe('GET /testimonies/featured', () => {
  it('returns up to 5 published, featured testimonies from the user’s church', async () => {
    for (let i = 0; i < 6; i++) await createTestimony(w.memberA, { title: `featured-${i}`, isFeatured: true });
    await createTestimony(w.memberA, { title: 'featured-draft', isFeatured: true, isPublished: false });
    await createTestimony(w.memberA, { title: 'not-featured' });
    await createTestimony(w.memberB, { title: 'b-featured', isFeatured: true });

    const res = await api().get(`${URL}/featured`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(5);
    for (const t of res.body.data) expect(t.title).toMatch(/^featured-\d$/);
  });
});

describe('GET /testimonies/:id', () => {
  it('returns one from the user’s church, 403 for another church, 404 if unknown', async () => {
    const mine = await createTestimony(w.memberA);
    const theirs = await createTestimony(w.memberB);
    expect((await api().get(`${URL}/${mine.id}`).set(bearer(w.memberA2))).status).toBe(200);
    expect((await api().get(`${URL}/${theirs.id}`).set(bearer(w.memberA))).status).toBe(403);
    expect((await api().get(`${URL}/${NON_EXISTENT_ID}`).set(bearer(w.memberA))).status).toBe(404);
  });
});

describe('editing and deleting testimonies', () => {
  it.each(['memberA', 'adminA', 'pastorA'] as const)('%s can edit the testimony', async (who) => {
    const t = await createTestimony(w.memberA);
    const res = await api().put(`${URL}/${t.id}`).set(bearer(w[who])).send({ title: 'Edited' });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Edited');
  });

  it.each(['memberA2', 'leaderA', 'adminB'] as const)('%s cannot edit someone else’s testimony', async (who) => {
    const t = await createTestimony(w.memberA);
    expect((await api().put(`${URL}/${t.id}`).set(bearer(w[who])).send({ title: 'x' })).status).toBe(403);
  });

  it('an admin can publish and feature a testimony', async () => {
    const t = await createTestimony(w.memberA, { isPublished: false });
    const res = await api().put(`${URL}/${t.id}`).set(bearer(w.adminA)).send({ isPublished: true, isFeatured: true });
    expect(res.body.data).toMatchObject({ isPublished: true, isFeatured: true });
  });

  it('[#10] the author can publish their own testimony when they choose', async () => {
    const t = await createTestimony(w.memberA, { isPublished: false });
    const res = await api().put(`${URL}/${t.id}`).set(bearer(w.memberA)).send({ isPublished: true });
    expect(res.status).toBe(200);
    expect((await prisma.testimony.findUniqueOrThrow({ where: { id: t.id } })).isPublished).toBe(true);
  });

  // [#5] The API may ignore these fields or reject the request, but must never apply them.
  it('[#5] the author cannot feature their own testimony (only admins and pastors can)', async () => {
    const t = await createTestimony(w.memberA);
    const res = await api().put(`${URL}/${t.id}`).set(bearer(w.memberA)).send({ isFeatured: true });
    expect(res.status).toBeLessThan(500);
    expect((await prisma.testimony.findUniqueOrThrow({ where: { id: t.id } })).isFeatured).toBe(false);
  });

  it('[#5] an update cannot change the author or move it to another church', async () => {
    const t = await createTestimony(w.memberA);
    const res = await api()
      .put(`${URL}/${t.id}`)
      .set(bearer(w.adminA))
      .send({ title: 'x', authorId: w.memberA2.id, churchId: w.churchB.id });
    expect(res.status).toBeLessThan(500);
    const after = await prisma.testimony.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.authorId).toBe(w.memberA.id);
    expect(after.churchId).toBe(w.churchA.id);
  });

  it.each(['memberA', 'adminA', 'pastorA'] as const)('%s can delete the testimony', async (who) => {
    const t = await createTestimony(w.memberA);
    expect((await api().delete(`${URL}/${t.id}`).set(bearer(w[who]))).status).toBe(200);
    expect(await prisma.testimony.findUnique({ where: { id: t.id } })).toBeNull();
  });

  it.each(['memberA2', 'leaderA', 'adminB'] as const)('%s cannot delete someone else’s testimony', async (who) => {
    const t = await createTestimony(w.memberA);
    expect((await api().delete(`${URL}/${t.id}`).set(bearer(w[who]))).status).toBe(403);
  });
});

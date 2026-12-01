import { User } from '@prisma/client';
import { api, bearer, createWorld, NON_EXISTENT_ID, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/prayers';

const createPrayer = (requester: User, data: Record<string, unknown> = {}) =>
  prisma.prayerRequest.create({
    data: {
      title: 'Please pray',
      description: 'Details',
      requesterId: requester.id,
      churchId: requester.churchId!,
      ...data,
    } as any,
  });

describe('POST /prayers', () => {
  it('any church member can create a prayer request', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.memberA))
      .send({ title: 'Healing', description: 'For my mother', category: 'HEALTH', isAnonymous: true });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      title: 'Healing',
      category: 'HEALTH',
      status: 'ACTIVE',
      isAnonymous: true,
      isPrivate: false,
      requesterId: w.memberA.id,
      churchId: w.churchA.id,
    });
  });

  it('defaults the category to OTHER', async () => {
    const res = await api().post(URL).set(bearer(w.memberA)).send({ title: 't', description: 'd' });
    expect(res.body.data.category).toBe('OTHER');
  });

  it.each([
    ['missing title', { description: 'd' }],
    ['missing description', { title: 't' }],
    ['invalid category', { title: 't', description: 'd', category: 'WEATHER' }],
  ])('validates input: %s', async (_label, body) => {
    expect((await api().post(URL).set(bearer(w.memberA)).send(body)).status).toBe(400);
  });
});

describe('GET /prayers', () => {
  it('lists public requests plus the user’s own private ones, only from their church', async () => {
    await createPrayer(w.memberA, { title: 'public-a' });
    await createPrayer(w.memberA, { title: 'private-mine', isPrivate: true });
    await createPrayer(w.memberA2, { title: 'private-other', isPrivate: true });
    await createPrayer(w.memberB, { title: 'church-b' });

    const res = await api().get(`${URL}?limit=50`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.data.map((p: { title: string }) => p.title).sort()).toEqual(['private-mine', 'public-a']);
    expect(res.body.data.pagination.total).toBe(2);

    const other = await api().get(`${URL}?limit=50`).set(bearer(w.memberA2));
    expect(other.body.data.data.map((p: { title: string }) => p.title).sort()).toEqual(['private-other', 'public-a']);
  });

  it('includes the number of people praying', async () => {
    const p = await createPrayer(w.memberA);
    await prisma.prayer.create({ data: { prayerRequestId: p.id, userId: w.memberA2.id } });
    const res = await api().get(URL).set(bearer(w.memberA));
    expect(res.body.data.data[0]._count.prayers).toBe(1);
  });

  it.each(['memberA2', 'adminA'] as const)(
    '[#11] %s cannot find out who made an anonymous request (no name or id in the response)',
    async (who) => {
      const p = await createPrayer(w.memberA, { title: 'anon', isAnonymous: true });
      const res = await api().get(URL).set(bearer(w[who]));
      const item = res.body.data.data.find((x: { id: string }) => x.id === p.id);
      expect(item).toBeDefined();
      expect(item.requester ?? null).toBeNull();
      expect(item.requesterId ?? null).toBeNull();
      // Nothing anywhere in the item identifies the requester.
      const raw = JSON.stringify(item);
      expect(raw).not.toContain(w.memberA.id);
      expect(raw).not.toContain(w.memberA.email);
    }
  );

  it('[#11] the requester still sees their own anonymous request as theirs', async () => {
    const p = await createPrayer(w.memberA, { isAnonymous: true });
    const res = await api().get(URL).set(bearer(w.memberA));
    const item = res.body.data.data.find((x: { id: string }) => x.id === p.id);
    expect(item.requesterId).toBe(w.memberA.id);
  });

  it('[#11] non-anonymous requests still show the requester', async () => {
    const p = await createPrayer(w.memberA);
    const res = await api().get(URL).set(bearer(w.memberA2));
    const item = res.body.data.data.find((x: { id: string }) => x.id === p.id);
    expect(item.requester).toMatchObject({ id: w.memberA.id, firstName: 'Test' });
  });

  it('[#12] church admins and pastors do not see other people’s private requests (intended)', async () => {
    await createPrayer(w.memberA, { title: 'private', isPrivate: true });
    for (const who of ['adminA', 'pastorA'] as const) {
      const res = await api().get(URL).set(bearer(w[who]));
      expect(res.body.data.data).toHaveLength(0);
    }
  });

  it('[#15] each request says whether the current user has already prayed for it', async () => {
    const prayed = await createPrayer(w.memberA, { title: 'prayed' });
    const notPrayed = await createPrayer(w.memberA, { title: 'not-prayed' });
    await prisma.prayer.create({ data: { prayerRequestId: prayed.id, userId: w.memberA2.id } });

    const res = await api().get(URL).set(bearer(w.memberA2));
    const byId = Object.fromEntries(res.body.data.data.map((x: { id: string }) => [x.id, x]));
    expect(byId[prayed.id].hasPrayed).toBe(true);
    expect(byId[notPrayed.id].hasPrayed).toBe(false);

    // Someone else's prayer doesn't count as mine.
    const mine = await api().get(URL).set(bearer(w.memberA));
    expect(mine.body.data.data.find((x: { id: string }) => x.id === prayed.id).hasPrayed).toBe(false);
  });
});

describe('PUT /prayers/:id and PATCH /prayers/:id/answered', () => {
  it('the requester can update their prayer request', async () => {
    const p = await createPrayer(w.memberA);
    const res = await api().put(`${URL}/${p.id}`).set(bearer(w.memberA)).send({ title: 'Updated' });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Updated');
  });

  it.each(['memberA2', 'adminA'] as const)('%s cannot update someone else’s request', async (who) => {
    const p = await createPrayer(w.memberA);
    const res = await api().put(`${URL}/${p.id}`).set(bearer(w[who])).send({ title: 'Updated' });
    expect(res.status).toBe(403);
  });

  it('a request from another church is reported as not found', async () => {
    const p = await createPrayer(w.memberB);
    expect((await api().put(`${URL}/${p.id}`).set(bearer(w.memberA)).send({ title: 'x' })).status).toBe(404);
  });

  it('[#5] an update cannot change the requester or move the request to another church', async () => {
    const p = await createPrayer(w.memberA);
    const res = await api()
      .put(`${URL}/${p.id}`)
      .set(bearer(w.memberA))
      .send({ title: 'Updated', requesterId: w.memberA2.id, churchId: w.churchB.id });
    expect(res.status).toBeLessThan(500);
    const after = await prisma.prayerRequest.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.requesterId).toBe(w.memberA.id);
    expect(after.churchId).toBe(w.churchA.id);
  });

  it('the requester can mark it answered', async () => {
    const p = await createPrayer(w.memberA);
    const res = await api().patch(`${URL}/${p.id}/answered`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ANSWERED');
    expect(res.body.data.answeredAt).not.toBeNull();
  });

  it('nobody else can mark it answered', async () => {
    const p = await createPrayer(w.memberA);
    expect((await api().patch(`${URL}/${p.id}/answered`).set(bearer(w.memberA2))).status).toBe(403);
  });
});

describe('praying for a request', () => {
  it('records a prayer once and refuses a second one', async () => {
    const p = await createPrayer(w.memberA);
    const first = await api().post(`${URL}/${p.id}/pray`).set(bearer(w.memberA2));
    expect(first.status).toBe(200);
    const second = await api().post(`${URL}/${p.id}/pray`).set(bearer(w.memberA2));
    expect(second.status).toBe(409);
    expect(await prisma.prayer.count({ where: { prayerRequestId: p.id } })).toBe(1);
  });

  it('different people can each pray', async () => {
    const p = await createPrayer(w.memberA);
    await api().post(`${URL}/${p.id}/pray`).set(bearer(w.memberA));
    await api().post(`${URL}/${p.id}/pray`).set(bearer(w.memberA2));
    expect(await prisma.prayer.count({ where: { prayerRequestId: p.id } })).toBe(2);
  });

  it('removing a prayer deletes it', async () => {
    const p = await createPrayer(w.memberA);
    await api().post(`${URL}/${p.id}/pray`).set(bearer(w.memberA2));
    const res = await api().delete(`${URL}/${p.id}/pray`).set(bearer(w.memberA2));
    expect(res.status).toBe(200);
    expect(await prisma.prayer.count({ where: { prayerRequestId: p.id } })).toBe(0);
  });

  it('cannot pray for a request in another church', async () => {
    const p = await createPrayer(w.memberB);
    expect((await api().post(`${URL}/${p.id}/pray`).set(bearer(w.memberA))).status).toBe(404);
  });

  it('returns 404 for an unknown request', async () => {
    expect((await api().post(`${URL}/${NON_EXISTENT_ID}/pray`).set(bearer(w.memberA))).status).toBe(404);
  });

  it('[#16] removing a prayer you never made returns a 4xx, not a server error', async () => {
    const p = await createPrayer(w.memberA);
    const res = await api().delete(`${URL}/${p.id}/pray`).set(bearer(w.memberA2));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

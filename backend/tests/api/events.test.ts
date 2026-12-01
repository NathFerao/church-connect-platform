import { randomUUID } from 'crypto';
import { Church } from '@prisma/client';
import { api, bearer, createWorld, NON_EXISTENT_ID, prisma, resetDb, World } from '../helpers/fixtures';

// All dates in these tests are UTC; the test run sets TZ=UTC, like Render.
let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/events';
const DAY = 86400000;

const createEvent = (church: Church, data: Record<string, unknown> = {}) =>
  prisma.event.create({
    data: {
      title: 'Event',
      description: 'Desc',
      startTime: new Date(Date.now() + DAY),
      endTime: new Date(Date.now() + DAY + 3600000),
      churchId: church.id,
      ...data,
    } as any,
  });

const base = {
  title: 'Bible study',
  description: 'Weekly study',
  type: 'BIBLE_STUDY',
  location: 'Hall',
  startTime: '2027-01-04T18:00:00.000Z', // a Monday
  endTime: '2027-01-04T19:30:00.000Z',
};

const seriesOf = (groupId: string) =>
  prisma.event.findMany({ where: { recurrenceGroupId: groupId }, orderBy: { startTime: 'asc' } });

describe('POST /events — single events', () => {
  it.each(['adminA', 'pastorA', 'leaderA'] as const)('%s can create an event', async (who) => {
    const res = await api().post(URL).set(bearer(w[who])).send(base);
    expect(res.status).toBe(201);
    expect(res.body.data.seriesCount).toBe(1);
    expect(res.body.data.event).toMatchObject({
      title: 'Bible study',
      type: 'BIBLE_STUDY',
      churchId: w.churchA.id,
      startTime: base.startTime,
      endTime: base.endTime,
      recurrenceGroupId: null,
    });
  });

  it('a MEMBER cannot create events', async () => {
    expect((await api().post(URL).set(bearer(w.memberA)).send(base)).status).toBe(403);
  });

  it.each([
    ['missing title', { title: '' }],
    ['missing description', { description: '' }],
    ['invalid type', { type: 'PARTY' }],
    ['invalid start time', { startTime: 'tomorrow' }],
    ['missing end time', { endTime: undefined }],
    ['invalid recurrence type', { recurrence: { type: 'daily' } }],
    ['too many weeks', { recurrence: { type: 'weekly', weekDays: [1], weeksCount: 53 } }],
  ])('validates input: %s', async (_label, override) => {
    expect((await api().post(URL).set(bearer(w.adminA)).send({ ...base, ...override })).status).toBe(400);
  });

  it('[#8] a SUPER_ADMIN cannot create events (they are not part of a church)', async () => {
    expect((await api().post(URL).set(bearer(w.superAdmin)).send(base)).status).toBe(403);
  });

  it('[#18] rejects an event that ends before it starts', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, startTime: '2027-01-04T18:00:00.000Z', endTime: '2027-01-04T17:00:00.000Z' });
    expect(res.status).toBe(400);
    expect(await prisma.event.count()).toBe(0);
  });

  it('[#18] rejects a recurring event that ends before it starts', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, endTime: '2027-01-04T17:00:00.000Z', recurrence: { type: 'weekly', weekDays: [1], weeksCount: 2 } });
    expect(res.status).toBe(400);
    expect(await prisma.event.count()).toBe(0);
  });

  it('[#5] unknown fields in the body do not cause a server error', async () => {
    const res = await api().post(URL).set(bearer(w.adminA)).send({ ...base, notAField: 1 });
    expect(res.status).toBeLessThan(500);
  });
});

describe('POST /events — recurring events', () => {
  it('weekly: creates one event per chosen weekday for N weeks, keeping the time and duration', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, recurrence: { type: 'weekly', weekDays: [1, 3], weeksCount: 2 } });
    expect(res.status).toBe(201);
    expect(res.body.data.seriesCount).toBe(4);

    const events = await seriesOf(res.body.data.event.recurrenceGroupId);
    expect(events.map((e) => e.startTime.toISOString())).toEqual([
      '2027-01-04T18:00:00.000Z', // Mon
      '2027-01-06T18:00:00.000Z', // Wed
      '2027-01-11T18:00:00.000Z', // Mon
      '2027-01-13T18:00:00.000Z', // Wed
    ]);
    for (const e of events) expect(e.endTime.getTime() - e.startTime.getTime()).toBe(90 * 60000);
    expect(events.map((e) => e.recurrenceIndex)).toEqual([1, 2, 3, 4]);
    expect(new Set(events.map((e) => e.title))).toEqual(new Set(['Bible study']));
  });

  it('weekly: skips chosen weekdays that fall before the start date in the first week', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({
        ...base,
        startTime: '2027-01-06T18:00:00.000Z', // Wednesday
        endTime: '2027-01-06T19:00:00.000Z',
        recurrence: { type: 'weekly', weekDays: [1, 3], weeksCount: 2 },
      });
    const events = await seriesOf(res.body.data.event.recurrenceGroupId);
    expect(events.map((e) => e.startTime.toISOString().slice(0, 10))).toEqual(['2027-01-06', '2027-01-11', '2027-01-13']);
  });

  it('weekly: defaults to 4 weeks', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, recurrence: { type: 'weekly', weekDays: [1] } });
    expect(res.body.data.seriesCount).toBe(4);
  });

  it('weekly with no weekdays falls back to a single event', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, recurrence: { type: 'weekly', weekDays: [], weeksCount: 3 } });
    expect(res.status).toBe(201);
    expect(res.body.data.seriesCount).toBe(1);
  });

  it('custom: creates the start date plus each chosen date, sorted and de-duplicated', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, recurrence: { type: 'custom', customDates: ['2027-01-20', '2027-01-10', '2027-01-04', '2027-01-10'] } });
    expect(res.body.data.seriesCount).toBe(3);
    const events = await seriesOf(res.body.data.event.recurrenceGroupId);
    expect(events.map((e) => e.startTime.toISOString())).toEqual([
      '2027-01-04T18:00:00.000Z',
      '2027-01-10T18:00:00.000Z',
      '2027-01-20T18:00:00.000Z',
    ]);
  });
});

describe('GET /events', () => {
  it('lists the church’s events sorted by start time, with registration info for the caller', async () => {
    const later = await createEvent(w.churchA, { title: 'later', startTime: new Date(Date.now() + 3 * DAY) });
    const sooner = await createEvent(w.churchA, { title: 'sooner', startTime: new Date(Date.now() + DAY) });
    await createEvent(w.churchB, { title: 'church-b' });
    await prisma.eventRegistration.create({ data: { eventId: later.id, userId: w.memberA.id } });

    const res = await api().get(`${URL}?limit=50`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.data.map((e: { title: string }) => e.title)).toEqual(['sooner', 'later']);
    const byId = Object.fromEntries(res.body.data.data.map((e: { id: string }) => [e.id, e]));
    expect(byId[later.id]).toMatchObject({ isRegistered: true, _count: { registrations: 1 } });
    expect(byId[sooner.id]).toMatchObject({ isRegistered: false, _count: { registrations: 0 } });
    expect(res.body.data.pagination.total).toBe(2);
  });

  it('GET /events/upcoming returns only future events, soonest first, at most 10', async () => {
    await createEvent(w.churchA, { title: 'past', startTime: new Date(Date.now() - DAY), endTime: new Date(Date.now() - DAY + 1) });
    for (let i = 12; i >= 1; i--) await createEvent(w.churchA, { title: `future-${i}`, startTime: new Date(Date.now() + i * DAY) });

    const res = await api().get(`${URL}/upcoming`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(10);
    expect(res.body.data[0].title).toBe('future-1');
    expect(res.body.data.map((e: { title: string }) => e.title)).not.toContain('past');
  });

  it('GET /events/:id: own church 200, other church 403, unknown 404', async () => {
    const mine = await createEvent(w.churchA);
    const theirs = await createEvent(w.churchB);
    expect((await api().get(`${URL}/${mine.id}`).set(bearer(w.memberA))).status).toBe(200);
    expect((await api().get(`${URL}/${theirs.id}`).set(bearer(w.memberA))).status).toBe(403);
    expect((await api().get(`${URL}/${NON_EXISTENT_ID}`).set(bearer(w.memberA))).status).toBe(404);
  });
});

describe('updating and deleting events', () => {
  it('a leader can update an event; a member cannot', async () => {
    const e = await createEvent(w.churchA);
    const ok = await api().put(`${URL}/${e.id}`).set(bearer(w.leaderA)).send({ title: 'Renamed' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.title).toBe('Renamed');
    expect((await api().put(`${URL}/${e.id}`).set(bearer(w.memberA)).send({ title: 'x' })).status).toBe(403);
  });

  it('[#18] an update cannot make the event end before it starts', async () => {
    const e = await createEvent(w.churchA);
    const res = await api()
      .put(`${URL}/${e.id}`)
      .set(bearer(w.adminA))
      .send({ endTime: new Date(e.startTime.getTime() - 3600000).toISOString() });
    expect(res.status).toBe(400);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: e.id } })).endTime).toEqual(e.endTime);
  });

  it('[#5] an update cannot move the event to another church or change its series', async () => {
    const e = await createEvent(w.churchA);
    const res = await api()
      .put(`${URL}/${e.id}`)
      .set(bearer(w.adminA))
      .send({ title: 'x', churchId: w.churchB.id, recurrenceGroupId: randomUUID() });
    expect(res.status).toBeLessThan(500);
    const after = await prisma.event.findUniqueOrThrow({ where: { id: e.id } });
    expect(after.churchId).toBe(w.churchA.id);
    expect(after.recurrenceGroupId).toBeNull();
  });

  it('cannot update or delete another church’s event', async () => {
    const e = await createEvent(w.churchB);
    expect((await api().put(`${URL}/${e.id}`).set(bearer(w.adminA)).send({ title: 'x' })).status).toBe(403);
    expect((await api().delete(`${URL}/${e.id}`).set(bearer(w.adminA))).status).toBe(403);
    expect(await prisma.event.findUnique({ where: { id: e.id } })).not.toBeNull();
  });

  it('deletes a single event', async () => {
    const e = await createEvent(w.churchA);
    expect((await api().delete(`${URL}/${e.id}`).set(bearer(w.adminA))).status).toBe(200);
    expect(await prisma.event.findUnique({ where: { id: e.id } })).toBeNull();
  });

  it('a member cannot delete events', async () => {
    const e = await createEvent(w.churchA);
    expect((await api().delete(`${URL}/${e.id}`).set(bearer(w.memberA))).status).toBe(403);
  });

  it('DELETE /events/series/:groupId deletes every event in the series and nothing else', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .send({ ...base, recurrence: { type: 'weekly', weekDays: [1], weeksCount: 3 } });
    const groupId = res.body.data.event.recurrenceGroupId;
    const standalone = await createEvent(w.churchA);

    const del = await api().delete(`${URL}/series/${groupId}`).set(bearer(w.leaderA));
    expect(del.status).toBe(200);
    expect(del.body.data).toEqual({ count: 3 });
    expect(await prisma.event.count({ where: { recurrenceGroupId: groupId } })).toBe(0);
    expect(await prisma.event.findUnique({ where: { id: standalone.id } })).not.toBeNull();
  });

  it('deleting a series from another church, or an unknown series, returns 404', async () => {
    const groupId = randomUUID();
    await createEvent(w.churchB, { recurrenceGroupId: groupId, recurrenceIndex: 1 });
    expect((await api().delete(`${URL}/series/${groupId}`).set(bearer(w.adminA))).status).toBe(404);
    expect(await prisma.event.count({ where: { recurrenceGroupId: groupId } })).toBe(1);
    expect((await api().delete(`${URL}/series/${randomUUID()}`).set(bearer(w.adminA))).status).toBe(404);
  });
});

describe('event registration', () => {
  it('a member can register once and then leave', async () => {
    const e = await createEvent(w.churchA);
    expect((await api().post(`${URL}/${e.id}/register`).set(bearer(w.memberA))).status).toBe(200);
    expect((await api().post(`${URL}/${e.id}/register`).set(bearer(w.memberA))).status).toBe(409);
    expect(await prisma.eventRegistration.count({ where: { eventId: e.id } })).toBe(1);

    expect((await api().delete(`${URL}/${e.id}/register`).set(bearer(w.memberA))).status).toBe(200);
    expect(await prisma.eventRegistration.count({ where: { eventId: e.id } })).toBe(0);
  });

  it('refuses registration when the event is full', async () => {
    const e = await createEvent(w.churchA, { maxCapacity: 1 });
    expect((await api().post(`${URL}/${e.id}/register`).set(bearer(w.memberA))).status).toBe(200);
    const full = await api().post(`${URL}/${e.id}/register`).set(bearer(w.memberA2));
    expect(full.status).toBe(409);
    expect(full.body.error).toBe('Event is full');
  });

  it('cannot register for another church’s event', async () => {
    const e = await createEvent(w.churchB);
    expect((await api().post(`${URL}/${e.id}/register`).set(bearer(w.memberA))).status).toBe(403);
  });

  it('[#16] leaving an event you never registered for returns a 4xx, not a server error', async () => {
    const e = await createEvent(w.churchA);
    const res = await api().delete(`${URL}/${e.id}/register`).set(bearer(w.memberA));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

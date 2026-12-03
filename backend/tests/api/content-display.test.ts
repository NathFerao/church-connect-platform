import { User } from '@prisma/client';
import { api, bearer, createWorld, prisma, resetDb, World } from '../helpers/fixtures';

/**
 * Per-church display windows: how many days announcements, prayer requests,
 * testimonies and events stay in the lists. 0 means no limit. The window
 * applies to every role (admins included) on the list endpoints; detail,
 * edit and delete are not windowed.
 */

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const SETTINGS = '/api/v1/churches/settings';
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const daysFromNow = (n: number) => new Date(Date.now() + n * DAY);

const setWindows = (churchId: string, days: Partial<Record<'announcement' | 'prayer' | 'testimony' | 'event', number>>) =>
  prisma.church.update({
    where: { id: churchId },
    data: {
      ...(days.announcement !== undefined && { announcementDisplayDays: days.announcement }),
      ...(days.prayer !== undefined && { prayerDisplayDays: days.prayer }),
      ...(days.testimony !== undefined && { testimonyDisplayDays: days.testimony }),
      ...(days.event !== undefined && { eventDisplayDays: days.event }),
    } as any,
  });

const announcement = (author: User, title: string, createdAt: Date, churchId: string | null = author.churchId) =>
  prisma.announcement.create({
    data: { title, content: 'c', isPublished: true, authorId: author.id, churchId, createdAt } as any,
  });

const prayer = (requester: User, title: string, createdAt: Date) =>
  prisma.prayerRequest.create({
    data: { title, description: 'd', requesterId: requester.id, churchId: requester.churchId!, createdAt } as any,
  });

const testimony = (author: User, title: string, createdAt: Date) =>
  prisma.testimony.create({
    data: { title, content: 'c', isPublished: true, authorId: author.id, churchId: author.churchId!, createdAt } as any,
  });

const event = (creator: User, title: string, startTime: Date) =>
  prisma.event.create({
    data: {
      title,
      description: 'd',
      startTime,
      endTime: new Date(startTime.getTime() + 60 * 60 * 1000),
      churchId: creator.churchId!,
    } as any,
  });

const titlesFrom = (body: any) => body.data.data.map((r: { title: string }) => r.title).sort();

const list = async (path: string, user: User) => {
  const res = await api().get(`${path}?limit=100`).set(bearer(user));
  expect(res.status).toBe(200);
  return titlesFrom(res.body);
};

describe('church display settings (GET/PUT /churches/settings)', () => {
  it('new churches default to 30 days for each content type', async () => {
    const res = await api().get(SETTINGS).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      announcementDisplayDays: 30,
      prayerDisplayDays: 30,
      testimonyDisplayDays: 30,
      eventDisplayDays: 30,
    });
  });

  it('a church admin can change each window', async () => {
    const res = await api()
      .put(SETTINGS)
      .set(bearer(w.adminA))
      .send({ announcementDisplayDays: 7, prayerDisplayDays: 14, testimonyDisplayDays: 0, eventDisplayDays: 60 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      announcementDisplayDays: 7,
      prayerDisplayDays: 14,
      testimonyDisplayDays: 0,
      eventDisplayDays: 60,
    });
  });

  it('a super admin acting on their own church can change them too', async () => {
    const res = await api().put(SETTINGS).set(bearer(w.superAdmin)).send({ eventDisplayDays: 90 });
    expect(res.status).toBe(200);
    expect(res.body.data.eventDisplayDays).toBe(90);
  });

  it.each(['pastorA', 'leaderA', 'memberA'] as const)('%s cannot change them (403)', async (who) => {
    const res = await api().put(SETTINGS).set(bearer(w[who])).send({ announcementDisplayDays: 1 });
    expect(res.status).toBe(403);
  });

  it.each([-1, 366, 1.5, 'abc', null])('rejects %p (400)', async (value) => {
    const res = await api().put(SETTINGS).set(bearer(w.adminA)).send({ prayerDisplayDays: value });
    expect(res.status).toBe(400);
  });

  it('one church’s settings never change another church’s', async () => {
    await api().put(SETTINGS).set(bearer(w.adminA)).send({ announcementDisplayDays: 5 });
    const res = await api().get(SETTINGS).set(bearer(w.adminB));
    expect(res.body.data.announcementDisplayDays).toBe(30);
  });
});

describe('announcements list is windowed by announcementDisplayDays', () => {
  it('hides announcements created before the window, for every role including admins', async () => {
    await announcement(w.adminA, 'Recent', daysAgo(2));
    await announcement(w.adminA, 'Old', daysAgo(45));

    expect(await list('/api/v1/announcements', w.memberA)).toEqual(['Recent']);
    expect(await list('/api/v1/announcements', w.adminA)).toEqual(['Recent']);
    expect(await list('/api/v1/announcements', w.superAdmin)).toEqual(['Recent']);
  });

  it('a 0 window shows everything', async () => {
    await setWindows(w.churchA.id, { announcement: 0 });
    await announcement(w.adminA, 'Recent', daysAgo(2));
    await announcement(w.adminA, 'Old', daysAgo(400));

    expect(await list('/api/v1/announcements', w.memberA)).toEqual(['Old', 'Recent']);
  });

  it('the window uses the viewer’s church, not the author’s', async () => {
    await setWindows(w.churchA.id, { announcement: 7 });
    await announcement(w.adminB, 'B 20 days old', daysAgo(20)); // church B's post, B's window is 30

    expect(await list('/api/v1/announcements', w.memberB)).toEqual(['B 20 days old']);
  });

  it('an app-wide announcement follows the viewing church’s window', async () => {
    await setWindows(w.churchA.id, { announcement: 10 });
    await announcement(w.superAdmin, 'App-wide 20 days old', daysAgo(20), null);

    expect(await list('/api/v1/announcements', w.memberA)).toEqual([]);
    expect(await list('/api/v1/announcements', w.memberB)).toEqual(['App-wide 20 days old']);
  });

  it('the count used for the dashboard total respects the window', async () => {
    await announcement(w.adminA, 'Recent', daysAgo(1));
    await announcement(w.adminA, 'Old', daysAgo(90));

    const res = await api().get('/api/v1/announcements?limit=1').set(bearer(w.memberA));
    expect(res.body.data.pagination.total).toBe(1);
  });

  it('an old announcement can still be opened and edited by a church admin', async () => {
    const old = await announcement(w.adminA, 'Old', daysAgo(90));

    const get = await api().get(`/api/v1/announcements/${old.id}`).set(bearer(w.adminA));
    expect(get.status).toBe(200);

    const put = await api().put(`/api/v1/announcements/${old.id}`).set(bearer(w.adminA)).send({ title: 'Edited' });
    expect(put.status).toBe(200);
  });
});

describe('prayer requests list is windowed by prayerDisplayDays', () => {
  it('hides prayer requests older than the window', async () => {
    await prayer(w.memberA, 'Recent prayer', daysAgo(3));
    await prayer(w.memberA, 'Old prayer', daysAgo(31));

    expect(await list('/api/v1/prayers', w.memberA)).toEqual(['Recent prayer']);
    expect(await list('/api/v1/prayers', w.adminA)).toEqual(['Recent prayer']);
  });

  it('uses its own setting, separate from announcements', async () => {
    await setWindows(w.churchA.id, { prayer: 60, announcement: 1 });
    await prayer(w.memberA, 'Old prayer', daysAgo(45));

    expect(await list('/api/v1/prayers', w.memberA)).toEqual(['Old prayer']);
  });

  it('a 0 window shows every prayer request', async () => {
    await setWindows(w.churchA.id, { prayer: 0 });
    await prayer(w.memberA, 'Ancient prayer', daysAgo(500));

    expect(await list('/api/v1/prayers', w.memberA)).toEqual(['Ancient prayer']);
  });
});

describe('testimonies list is windowed by testimonyDisplayDays', () => {
  it('hides testimonies older than the window', async () => {
    await testimony(w.adminA, 'Recent testimony', daysAgo(1));
    await testimony(w.adminA, 'Old testimony', daysAgo(31));

    expect(await list('/api/v1/testimonies', w.memberA)).toEqual(['Recent testimony']);
    expect(await list('/api/v1/testimonies', w.adminA)).toEqual(['Recent testimony']);
  });

  it('hides old featured testimonies from the featured list too', async () => {
    const old = await testimony(w.adminA, 'Old featured', daysAgo(40));
    await prisma.testimony.update({ where: { id: old.id }, data: { isFeatured: true } });

    const res = await api().get('/api/v1/testimonies/featured').set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });
});

describe('events list is windowed by eventDisplayDays (past events only)', () => {
  it('keeps upcoming events and past events inside the window, hides older past events', async () => {
    await event(w.adminA, 'Next month', daysFromNow(30));
    await event(w.adminA, 'Last week', daysAgo(7));
    await event(w.adminA, 'Two months ago', daysAgo(60));

    expect(await list('/api/v1/events', w.memberA)).toEqual(['Last week', 'Next month']);
    expect(await list('/api/v1/events', w.adminA)).toEqual(['Last week', 'Next month']);
  });

  it('a 0 window keeps every past event', async () => {
    await setWindows(w.churchA.id, { event: 0 });
    await event(w.adminA, 'Two years ago', daysAgo(730));

    expect(await list('/api/v1/events', w.memberA)).toEqual(['Two years ago']);
  });

  it('a larger window keeps older past events visible', async () => {
    await setWindows(w.churchA.id, { event: 90 });
    await event(w.adminA, 'Two months ago', daysAgo(60));

    expect(await list('/api/v1/events', w.memberA)).toEqual(['Two months ago']);
  });
});

describe('church isolation for display windows', () => {
  it('a member of church B never sees church A content outside B’s window, and vice versa', async () => {
    await setWindows(w.churchB.id, { testimony: 5 });
    await testimony(w.adminA, 'A testimony 10 days old', daysAgo(10));
    await testimony(w.adminB, 'B testimony 10 days old', daysAgo(10));

    expect(await list('/api/v1/testimonies', w.memberA)).toEqual(['A testimony 10 days old']);
    expect(await list('/api/v1/testimonies', w.memberB)).toEqual([]);
  });
});

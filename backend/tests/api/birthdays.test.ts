import { api, bearer, createUser, createWorld, prisma, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
});

const URL = '/api/v1/users';
const TODAY = '2026-12-04';
type Auth = World['memberA'];

const setBirthday = (id: string, birthDate: string | null, extra: Record<string, unknown> = {}) =>
  prisma.user.update({
    where: { id },
    data: { birthDate: birthDate ? new Date(`${birthDate}T00:00:00.000Z`) : null, ...extra },
  });

const getBirthdays = (user: Auth, date: string | undefined = TODAY) =>
  api()
    .get(`${URL}/birthdays`)
    .query(date === undefined ? {} : { date })
    .set(bearer(user));

const names = (list: { firstName: string; lastName: string }[]) =>
  list.map((p) => `${p.firstName} ${p.lastName}`);

describe('GET /users/birthdays', () => {
  it('requires authentication', async () => {
    expect((await api().get(`${URL}/birthdays`)).status).toBe(401);
  });

  it('is open to every role in the church', async () => {
    for (const user of [w.superAdmin, w.adminA, w.pastorA, w.leaderA, w.memberA]) {
      expect((await getBirthdays(user)).status).toBe(200);
    }
  });

  it('refuses users who are not assigned to a church', async () => {
    expect((await getBirthdays(w.unassigned)).status).toBe(403);
  });

  it('returns empty lists when nobody in the church has a birthday', async () => {
    const res = await getBirthdays(w.memberA);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ date: TODAY, today: [], upcoming: [] });
  });

  it('returns the caller\'s own birthday and snooze in "me" so the dashboard can prompt for it', async () => {
    const snoozed = new Date('2026-12-10T09:00:00.000Z');
    await setBirthday(w.memberA.id, null, { birthdayPromptSnoozedUntil: snoozed });
    const none = await getBirthdays(w.memberA);
    expect(none.body.data.me).toEqual({ birthDate: null, birthdayPromptSnoozedUntil: snoozed.toISOString() });

    await setBirthday(w.memberA.id, '1990-06-15');
    const set = await getBirthdays(w.memberA);
    expect(set.body.data.me.birthDate).toBe('1990-06-15');
  });

  it('puts today in "today" and the next 7 days (excluding today) in "upcoming", sorted by days until', async () => {
    const tina = await createUser({ churchId: w.churchA.id, firstName: 'Tina', lastName: 'Today' });
    const ugo = await createUser({ churchId: w.churchA.id, firstName: 'Ugo', lastName: 'Tomorrow' });
    const vic = await createUser({ churchId: w.churchA.id, firstName: 'Vic', lastName: 'Week' });
    const wes = await createUser({ churchId: w.churchA.id, firstName: 'Wes', lastName: 'TooFar' });
    const yan = await createUser({ churchId: w.churchA.id, firstName: 'Yan', lastName: 'Past' });
    await setBirthday(tina.id, '1990-12-04');
    await setBirthday(ugo.id, '1985-12-05');
    await setBirthday(vic.id, '2001-12-11');
    await setBirthday(wes.id, '1978-12-12');
    await setBirthday(yan.id, '1999-12-03');

    const res = await getBirthdays(w.memberA);
    expect(res.status).toBe(200);
    expect(names(res.body.data.today)).toEqual(['Tina Today']);
    expect(res.body.data.today[0]).toMatchObject({ daysUntil: 0, nextBirthday: '2026-12-04' });
    expect(names(res.body.data.upcoming)).toEqual(['Ugo Tomorrow', 'Vic Week']);
    expect(res.body.data.upcoming.map((p: { daysUntil: number }) => p.daysUntil)).toEqual([1, 7]);
    expect(res.body.data.upcoming[1]).toMatchObject({ nextBirthday: '2026-12-11' });
  });

  it('never exposes a birthdate, year or password of another member', async () => {
    const tina = await createUser({ churchId: w.churchA.id, firstName: 'Tina', lastName: 'Today' });
    await setBirthday(tina.id, '1990-12-04');

    const res = await getBirthdays(w.memberA);
    const person = res.body.data.today[0];
    expect(person).not.toHaveProperty('birthDate');
    expect(person).not.toHaveProperty('password');
    expect(person).not.toHaveProperty('email');
    expect(Object.keys(person).sort()).toEqual(['avatarUrl', 'daysUntil', 'firstName', 'id', 'lastName', 'nextBirthday']);
  });

  it('leaves out inactive members', async () => {
    const ugo = await createUser({ churchId: w.churchA.id, firstName: 'Ugo', lastName: 'Inactive' });
    await setBirthday(ugo.id, '1985-12-05', { isActive: false });

    expect((await getBirthdays(w.memberA)).body.data.upcoming).toEqual([]);
  });

  it('leaves out members who have not added a birthday', async () => {
    expect((await getBirthdays(w.memberA)).body.data).toMatchObject({ date: TODAY, today: [], upcoming: [] });
  });

  it('only shows the caller\'s own church (church isolation)', async () => {
    const mine = await createUser({ churchId: w.churchA.id, firstName: 'Ann', lastName: 'Alpha' });
    const theirs = await createUser({ churchId: w.churchB.id, firstName: 'Bob', lastName: 'Beta' });
    await setBirthday(mine.id, '1990-12-04');
    await setBirthday(theirs.id, '1990-12-04');

    const fromA = await getBirthdays(w.memberA);
    expect(names(fromA.body.data.today)).toEqual(['Ann Alpha']);

    const fromB = await getBirthdays(w.memberB);
    expect(names(fromB.body.data.today)).toEqual(['Bob Beta']);
  });

  it('counts a 29 February birthday on 28 February in a non-leap year', async () => {
    const leap = await createUser({ churchId: w.churchA.id, firstName: 'Leah', lastName: 'Leap' });
    await setBirthday(leap.id, '2000-02-29');

    const feb28 = await getBirthdays(w.memberA, '2027-02-28');
    expect(names(feb28.body.data.today)).toEqual(['Leah Leap']);
    expect(feb28.body.data.today[0].nextBirthday).toBe('2027-02-28');

    const feb27 = await getBirthdays(w.memberA, '2027-02-27');
    expect(feb27.body.data.upcoming[0]).toMatchObject({ daysUntil: 1, nextBirthday: '2027-02-28' });

    const leapYear = await getBirthdays(w.memberA, '2028-02-29');
    expect(names(leapYear.body.data.today)).toEqual(['Leah Leap']);
  });

  it('rolls over the year end', async () => {
    const newYear = await createUser({ churchId: w.churchA.id, firstName: 'Nina', lastName: 'Newyear' });
    await setBirthday(newYear.id, '1990-01-02');

    const res = await getBirthdays(w.memberA, '2026-12-30');
    expect(res.body.data.upcoming[0]).toMatchObject({ daysUntil: 3, nextBirthday: '2027-01-02' });
  });

  it('validates the date parameter', async () => {
    expect((await getBirthdays(w.memberA, '2026-13-01')).status).toBe(400);
    expect((await getBirthdays(w.memberA, '2026-02-30')).status).toBe(400);
    expect((await getBirthdays(w.memberA, 'nope')).status).toBe(400);
  });
});

describe('birthday on own profile', () => {
  it('PUT /users/profile sets birthDate and GET /users/profile returns it', async () => {
    const put = await api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ birthDate: '1990-06-15' });
    expect(put.status).toBe(200);
    expect(put.body.data.birthDate).toMatch(/^1990-06-15/);

    const get = await api().get(`${URL}/profile`).set(bearer(w.memberA));
    expect(get.body.data.birthDate).toMatch(/^1990-06-15/);
  });

  it('PUT /users/profile with null clears the birthDate', async () => {
    await setBirthday(w.memberA.id, '1990-06-15');
    const res = await api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ birthDate: null });
    expect(res.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } })).birthDate).toBeNull();
  });

  it('rejects malformed, impossible, future and implausibly old birthdays', async () => {
    const send = (birthDate: string) => api().put(`${URL}/profile`).set(bearer(w.memberA)).send({ birthDate });
    expect((await send('15/06/1990')).status).toBe(400);
    expect((await send('1990-02-30')).status).toBe(400);
    expect((await send('2999-01-01')).status).toBe(400);
    expect((await send('1850-01-01')).status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } })).birthDate).toBeNull();
  });

  it('cannot set the snooze timestamp through the profile update', async () => {
    await api()
      .put(`${URL}/profile`)
      .set(bearer(w.memberA))
      .send({ birthdayPromptSnoozedUntil: '2999-01-01T00:00:00.000Z' });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } })).birthdayPromptSnoozedUntil).toBeNull();
  });
});

describe('POST /users/me/birthday-prompt/snooze', () => {
  it('requires authentication', async () => {
    expect((await api().post(`${URL}/me/birthday-prompt/snooze`)).status).toBe(401);
  });

  it('snoozes the profile prompt for 7 days from now', async () => {
    const before = Date.now();
    const res = await api().post(`${URL}/me/birthday-prompt/snooze`).set(bearer(w.memberA));
    expect(res.status).toBe(200);

    const until = new Date(res.body.data.birthdayPromptSnoozedUntil).getTime();
    const week = 7 * 24 * 60 * 60 * 1000;
    expect(until).toBeGreaterThanOrEqual(before + week - 1000);
    expect(until).toBeLessThanOrEqual(Date.now() + week + 1000);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: w.memberA.id } });
    expect(stored.birthdayPromptSnoozedUntil?.getTime()).toBe(until);
  });
});

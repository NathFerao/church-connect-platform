import { api, bearer, createUser, createWorld, prisma, resetDb, World } from '../helpers/fixtures';

/**
 * Paging across the list endpoints: a capped page size, pages that add up to
 * the whole list, and server-side member search/role filters (so they work
 * when the client only has one page loaded).
 */

let w: World;

beforeEach(async () => {
  await resetDb();
  w = await createWorld();
  // These paging tests seed announcements with fixed 2026 dates, which the
  // default 30-day display window would hide. Turn the window off for this church.
  await prisma.church.update({
    where: { id: w.churchA.id },
    data: { announcementDisplayDays: 0 } as any,
  });
});

const MAX = 200;

async function seedAnnouncements(n: number) {
  await prisma.announcement.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      title: `a-${String(i).padStart(3, '0')}`,
      content: 'c',
      isPublished: true,
      authorId: w.adminA.id,
      churchId: w.churchA.id,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
    })),
  });
}

describe('page size cap', () => {
  it(`clamps ?limit= above ${MAX} to ${MAX}`, async () => {
    await seedAnnouncements(MAX + 5);
    const res = await api().get('/api/v1/announcements?limit=100000').set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.data).toHaveLength(MAX);
    expect(res.body.data.pagination).toMatchObject({ limit: MAX, total: MAX + 5, totalPages: 2 });
  });

  it.each(['/api/v1/prayers', '/api/v1/testimonies', '/api/v1/events', '/api/v1/users/church-members'])(
    '%s reports the clamped limit',
    async (url) => {
      const res = await api().get(`${url}?limit=5000`).set(bearer(w.adminA));
      expect(res.status).toBe(200);
      expect(res.body.data.pagination.limit).toBe(MAX);
    }
  );

  it('falls back to defaults for nonsense page/limit values instead of failing', async () => {
    const res = await api().get('/api/v1/announcements?page=-3&limit=0').set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.pagination).toMatchObject({ page: 1, limit: 10 });
  });
});

describe('walking the pages', () => {
  it('pages are disjoint and together return every item exactly once', async () => {
    await seedAnnouncements(25);
    const seen: string[] = [];
    let totalPages = Infinity;
    for (let page = 1; page <= totalPages; page++) {
      const res = await api()
        .get(`/api/v1/announcements?page=${page}&limit=10&sortBy=createdAt&sortOrder=desc`)
        .set(bearer(w.memberA));
      expect(res.status).toBe(200);
      totalPages = res.body.data.pagination.totalPages;
      seen.push(...res.body.data.data.map((a: { title: string }) => a.title));
    }
    expect(totalPages).toBe(3);
    expect(seen).toHaveLength(25);
    expect(new Set(seen).size).toBe(25);
    expect(seen[0]).toBe('a-024'); // newest first
  });

  it('a page past the end is empty, not an error', async () => {
    await seedAnnouncements(3);
    const res = await api().get('/api/v1/announcements?page=9&limit=10').set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(res.body.data.data).toEqual([]);
    expect(res.body.data.pagination.total).toBe(3);
  });

  it('events: every page says whether the current user is registered', async () => {
    const events = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        prisma.event.create({
          data: {
            title: `e-${i}`,
            description: 'd',
            startTime: new Date(Date.UTC(2027, 0, i + 1, 10)),
            endTime: new Date(Date.UTC(2027, 0, i + 1, 11)),
            churchId: w.churchA.id,
          },
        })
      )
    );
    await prisma.eventRegistration.create({ data: { eventId: events[3].id, userId: w.memberA.id } });

    const page2 = await api()
      .get('/api/v1/events?page=2&limit=2&sortBy=startTime&sortOrder=asc')
      .set(bearer(w.memberA));
    expect(page2.body.data.data.map((e: { title: string; isRegistered: boolean }) => [e.title, e.isRegistered])).toEqual([
      ['e-2', false],
      ['e-3', true],
    ]);
    expect(page2.body.data.data[1]._count.registrations).toBe(1);
    // The raw registrations list is not leaked into the response
    expect(page2.body.data.data[1].registrations).toBeUndefined();
  });
});

describe('GET /users/church-members filters', () => {
  const URL = '/api/v1/users/church-members';
  const emails = (res: { body: { data: { data: { email: string }[] } } }) =>
    res.body.data.data.map((u) => u.email).sort();

  it('?role= returns only that role, and total counts only matches', async () => {
    const res = await api().get(`${URL}?role=LEADER`).set(bearer(w.memberA));
    expect(res.status).toBe(200);
    expect(emails(res)).toEqual(['leader2@a.test', 'leader@a.test']);
    expect(res.body.data.pagination.total).toBe(2);
  });

  it('?role=ALL means no role filter', async () => {
    const res = await api().get(`${URL}?role=ALL`).set(bearer(w.memberA));
    expect(res.body.data.pagination.total).toBe(7);
  });

  it('rejects an unknown role with 400', async () => {
    expect((await api().get(`${URL}?role=BISHOP`).set(bearer(w.memberA))).status).toBe(400);
  });

  it('?search= matches first name, last name or email, ignoring case', async () => {
    await createUser({ churchId: w.churchA.id, firstName: 'Zebedee', lastName: 'Quill', email: 'zq@a.test' });
    for (const q of ['zebedee', 'QUILL', 'zq@a']) {
      const res = await api().get(`${URL}?search=${encodeURIComponent(q)}`).set(bearer(w.memberA));
      expect(emails(res)).toEqual(['zq@a.test']);
      expect(res.body.data.pagination.total).toBe(1);
    }
  });

  it('search never reaches members of another church', async () => {
    const res = await api().get(`${URL}?search=b.test`).set(bearer(w.memberA));
    expect(res.body.data.data).toEqual([]);
  });

  it('search and role combine, and page through the matches', async () => {
    for (let i = 0; i < 5; i++) {
      await createUser({ churchId: w.churchA.id, role: 'LEADER', firstName: `Youth${i}`, email: `youth${i}@a.test` });
    }
    const p1 = await api().get(`${URL}?search=youth&role=LEADER&limit=2&page=1`).set(bearer(w.memberA));
    const p3 = await api().get(`${URL}?search=youth&role=LEADER&limit=2&page=3`).set(bearer(w.memberA));
    expect(p1.body.data.pagination).toMatchObject({ total: 5, totalPages: 3 });
    expect(p1.body.data.data).toHaveLength(2);
    expect(p3.body.data.data).toHaveLength(1);
  });
});

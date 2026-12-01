import { api, bearer, createWorld, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeAll(async () => {
  await resetDb();
  w = await createWorld();
});

const LISTS = [
  '/api/v1/announcements',
  '/api/v1/prayers',
  '/api/v1/testimonies',
  '/api/v1/events',
  '/api/v1/users/church-members',
];

describe('list sorting', () => {
  it.each(LISTS)('%s accepts a valid sort field', async (url) => {
    const res = await api().get(`${url}?sortBy=createdAt&sortOrder=desc`).set(bearer(w.adminA));
    expect(res.status).toBe(200);
  });

  it.each(LISTS)('[#16] %s answers an unknown sort field with 400, not a server error', async (url) => {
    const res = await api().get(`${url}?sortBy=notAField`).set(bearer(w.adminA));
    expect(res.status).toBe(400);
  });
});

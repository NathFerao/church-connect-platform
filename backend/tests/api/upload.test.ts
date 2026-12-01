import fs from 'fs';
import path from 'path';
import { api, bearer, createWorld, resetDb, World } from '../helpers/fixtures';

let w: World;
const created: string[] = [];

// Smallest valid PNG (1x1 pixel).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

beforeAll(async () => {
  await resetDb();
  w = await createWorld();
});

afterAll(() => {
  for (const file of created) fs.rmSync(file, { force: true });
});

const URL = '/api/v1/upload/logo';

describe('POST /upload/logo', () => {
  it('a church admin uploads a logo; it is saved and served from /uploads', async () => {
    const res = await api().post(URL).set(bearer(w.adminA)).attach('logo', PNG, { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.data.url).toMatch(new RegExp(`^/uploads/logos/${w.churchA.id}-\\d+\\.png$`));

    const file = path.join(process.cwd(), res.body.data.url);
    created.push(file);
    expect(fs.existsSync(file)).toBe(true);

    const served = await api().get(res.body.data.url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
  });

  it('the super admin can upload too', async () => {
    const res = await api().post(URL).set(bearer(w.superAdmin)).attach('logo', PNG, { filename: 'l.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    created.push(path.join(process.cwd(), res.body.data.url));
  });

  it('rejects files that are not images', async () => {
    const res = await api()
      .post(URL)
      .set(bearer(w.adminA))
      .attach('logo', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Only image files are allowed');
  });

  it('rejects a request without a file', async () => {
    const res = await api().post(URL).set(bearer(w.adminA));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No file uploaded');
  });

  it.each(['pastorA', 'memberA'] as const)('%s cannot upload a logo', async (who) => {
    const res = await api().post(URL).set(bearer(w[who])).attach('logo', PNG, { filename: 'l.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
  });

  it('requires authentication', async () => {
    expect((await api().post(URL).attach('logo', PNG, { filename: 'l.png', contentType: 'image/png' })).status).toBe(401);
  });

  it('[#16] a file over the 5 MB limit returns a 4xx, not a server error', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 0);
    const res = await api().post(URL).set(bearer(w.adminA)).attach('logo', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

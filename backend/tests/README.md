# Backend tests

Automated tests for the API. They call the real Express app over HTTP (with [Supertest](https://github.com/ladjs/supertest)) against a real PostgreSQL database, so they catch problems in routes, validation, permissions, business rules and database queries together.

## Running

```bash
cd backend
npm install          # first time only
npm test             # all tests (~1–2 minutes)
```

Other commands:

| Command | What it does |
|---|---|
| `npx jest tests/api/events.test.ts` | One file |
| `npx jest -t "weekly"` | Only tests whose name matches |
| `npm run test:watch` | Re-run on file changes |
| `npm run test:coverage` | Coverage report in `coverage/` |
| `npm run typecheck` | TypeScript check of `src/` and `tests/` |
| `TEST_VERBOSE=1 npm test` | Show the API's request and error logs (hidden by default) |

### The test database

You don't need to set anything up. Before the tests start, `tests/setup/global-setup.mjs`:

1. Starts a throwaway PostgreSQL 16 server from the `embedded-postgres` npm package, in a temp folder on a free port. No Docker and no local PostgreSQL needed.
2. Applies every migration in `prisma/migrations/`. A migration that doesn't apply cleanly fails the test run.
3. Stops the server and deletes the folder when the tests finish.

Your `backend/.env` is never used. Safeguards in `tests/setup/env.ts` and `global-setup.mjs` refuse to run against any database whose name doesn't contain `test`, so the tests can't wipe a development or production database.

To use your own PostgreSQL instead (for example the docker-compose one, or in CI), set `TEST_DATABASE_URL`. **That database is emptied**, and its name must contain `test`:
```bash
TEST_DATABASE_URL="postgresql://<user>:<password>@localhost:5432/church_connect_test" npm test
```

In tests:
- Email is never sent. `sendEmail` is mocked, and the password-reset tests read the link from the mock.
- Redis is never used.
- Google is never contacted. The tests check the redirect the API sends to Google.
- Rate limiting is turned off, except in `rate-limit.test.ts`.
- Times are UTC (`TZ=UTC`), as on Render.

## What is covered

| File | Covers |
|---|---|
| `api/health-and-auth-middleware.test.ts` | `/health`, 404s, token checks (missing, forged, expired, deactivated user, deleted user, role taken from the DB rather than the token), church-only routes blocked for unassigned users |
| `api/auth.test.ts` | Register, login, profile, change password, logout, forgot/reset password (email link, single-use, expiry), Google sign-in start and the mobile `redirect_uri` allowlist |
| `api/announcements.test.ts` | Who can create/edit/delete, drafts / scheduled / expired visibility per role, church isolation, pagination, validation |
| `api/prayers.test.ts` | Create, private visibility, requester-only edit and "answered", praying once / un-praying, church isolation |
| `api/testimonies.test.ts` | Create, published visibility per role, featured list, edit/delete permissions |
| `api/events.test.ts` | Create permissions, weekly and custom recurring series (exact dates and durations), list/upcoming, edit/delete, delete whole series, registration, capacity |
| `api/churches.test.ts` | Church sign-up, branding settings, slug regeneration, super-admin management, cascade delete |
| `api/content-display.test.ts` | Per-church display windows (days, 0 = no limit) for announcements, prayers, testimonies and events: defaults, admin-only changes, validation, server-side list filtering for every role, church isolation |
| `api/users.test.ts` | Own profile and password, member list, creating members, activate/deactivate, roles (last-admin rule), assigning users by email, unassigned users |
| `api/birthdays.test.ts` | Today's and next week's member birthdays (church-only, all roles, church isolation, inactive members excluded, no birth year exposed), 29 February and year-end rollover, own birthday in the profile, the "remind me later" snooze |
| `api/upload.test.ts` | Logo upload, file type checks, permissions, serving the file |
| `api/rate-limit.test.ts` | Failed-login limit (20 per 15 minutes) and API limit headers |
| `unit/utils.test.ts` | Slugs, query parsing, response shapes, error classes, mobile OAuth redirect rules |

`helpers/fixtures.ts` builds a standard "world" for most tests: two churches, one user of each role, a super admin and a user without a church.

### `todo` tests

Tests listed as **todo** (✎ in the output) are behaviour that looks wrong or whose intent is unclear. They're recorded but not asserted, so they don't fail the run. Once the intended behaviour is decided, turn each one into a real test (and fix the code if needed).

## Writing a new test

```ts
import { api, bearer, createWorld, resetDb, World } from '../helpers/fixtures';

let w: World;
beforeEach(async () => { await resetDb(); w = await createWorld(); });

it('members can list announcements', async () => {
  const res = await api().get('/api/v1/announcements').set(bearer(w.memberA));
  expect(res.status).toBe(200);
});
```

Name files `*.test.ts` and put them under `tests/`.

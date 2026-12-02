# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

Church Connect is a multi-tenant church management platform made of three independent npm projects. Each has its own `package.json` and lockfile, so run `npm install` inside each one. There are no workspaces.

- `backend/`: Express 5 + TypeScript REST API, Prisma (PostgreSQL), optional Redis
- `web-frontend/`: Next.js 16 (App Router) + React 19, Tailwind v4, shadcn/ui, Zustand, React Query
- `mobile-app/`: Expo 54 / React Native 0.81, React Native Paper (MD3), React Navigation, Zustand, React Query

Setup docs: the root `README.md` covers the overview and local quick start. Each app's `README.md` covers env vars, external services (Google OAuth, SMTP, Redis, Neon) and deployment (Render, Vercel, EAS). Every app has a `.env.example`. When you add or rename an env var, update the matching `.env.example` and README.

## Commands

Local infrastructure (Postgres 16, Redis 7, MinIO) runs from `docker-compose.yml`:
```
docker compose up -d
```

Root (`concurrently`):
```
npm run dev:backend    # backend only
npm run dev:web        # web only
npm run dev:all        # both
```

Setup scripts (`scripts/`, Node built-ins only so they run before any `npm install`; shared helpers in `scripts/lib.js`):
```
npm run setup:local    # interactive: writes the 3 env files, npm install x4, DB (Docker or own Postgres), migrate + seed, starts api/web/Expo
npm run start:local    # same as setup:local --start: no prompts or installs, just DB + migrate deploy + start
npm run setup:prod     # prints Render/Vercel/Google/EAS values; optional migrate + seed against Neon. Deploys nothing
```
`setup:local` saves non-secret answers in `.local-setup.json` (git-ignored) and edits env files in place (`writeEnv` keeps other keys). The web port must stay 3000 because dev CORS only allows it. If you add an env var the local setup should ask for, add it to `askEverything`/`writeEnvFiles` in `scripts/setup-local.js` too.

Backend (`cd backend`):
```
npm run dev              # nodemon + ts-node src/server.ts, port 5000
npm run build            # tsc -> dist/
npm run lint / lint:fix  # eslint
npm run format           # prettier on src/
npm run prisma:migrate   # prisma migrate dev (create/apply migration)
npm run prisma:generate  # regenerate client after schema edits
npm run prisma:seed      # prisma/seed.ts
npm run prisma:studio
```

Web (`cd web-frontend`): `npm run dev` (port 3000), `npm run build`, `npm run lint`.

Mobile (`cd mobile-app`): `npm start` (Expo), `npm run android` / `npm run ios` (dev-client builds). EAS profiles (`development`, `preview` APK, `production`) are in `eas.json`.

No project has a test suite. The backend `npm test` is a placeholder echo.

## Backend architecture

Requests flow **routes → controllers → services → repositories → Prisma**:

- `routes/*.routes.ts` wire `express-validator` chains + the `validate` middleware, plus `authenticate` / `authorize(...roles)` from `middleware/auth.ts`. Everything is mounted under `/api/v1` (`routes/index.ts`). Static uploads are served from `/uploads`. `/health` sits outside the rate limiter.
- Controllers are classes with arrow-function handlers that call a service and respond with helpers from `utils/helpers.ts` (`successResponse`, `paginatedResponse`).
- Services hold the business rules: per-resource permission checks (e.g. author-or-admin edits) and church ownership checks.
- Repositories extend `BaseRepository<T>` (`repositories/base.repository.ts`), which wraps a Prisma delegate and adds church-scoped queries such as `findByChurch`.
- Paging: `parseQueryParams` (`utils/helpers.ts`) clamps `?limit=` to `MAX_PAGE_LIMIT` (200). The clients load 20 per page and fetch more on demand. `GET /users/church-members` also takes `search` (name or email, case-insensitive) and `role`. Filter on the server, never over a loaded page.
- Response shape: `{ success, data, message }`. Paginated endpoints nest it as `data: { data: [...], pagination: { page, limit, total, totalPages } }`, so clients read lists as `res.data.data?.data ?? []`. List endpoints take `page`, `limit`, `sortBy` and `sortOrder` query params.
- Throw the `AppError` subclasses from `utils/errors.ts` (`BadRequestError`, `NotFoundError`, `ForbiddenError`, ...). `middleware/errorHandler.ts` turns them into HTTP responses.
- Configuration and env defaults live in `config/constants.ts`. Other `config/` files cover Prisma, Redis (which is skipped when it isn't configured), nodemailer SMTP and the Passport Google OAuth strategy, which is only registered when `GOOGLE_CLIENT_ID`/`SECRET` are set.

### Multi-tenancy and roles

- Every domain model (Announcement, PrayerRequest, Testimony, Event, Group, Sermon, Donation, Attendance, ...) has a `churchId` with cascade delete.
- `authenticate` loads the user with Prisma on each request and sets `req.user` and `req.churchId` (an empty string if the user has no church). Services must filter or verify by `req.churchId`. Tenant isolation is enforced in code, not by the database.
- `User.churchId` is nullable. A user who isn't assigned to a church gets sent to an "unassigned" screen on both clients (`web-frontend/src/app/unassigned`, mobile `UnassignedScreen`). Use the `requireChurch` middleware to guard church-only routes.
- Roles (`UserRole` enum): `SUPER_ADMIN`, `CHURCH_ADMIN`, `PASTOR`, `LEADER`, `MEMBER`. `SUPER_ADMIN` bypasses the same-church checks in `middleware/tenancy.ts` and manages churches through `web-frontend/src/app/admin/*`.
- Express matches routes in order. Declare literal-segment routes such as `/events/series/:groupId` before `/:id` routes.

### Auth details

- JWT payload: `{ userId, email, churchId, role }`. Logout stores a SHA-256 hash of the token in the `revoked_tokens` table until it expires, and `authenticate` rejects revoked tokens (`utils/tokens.ts`). No Redis needed.
- `POST /churches/register` (create a church plus its first admin) is super-admin only. `POST /auth/register` ignores any `churchId`: new users start unassigned.
- A church must always keep at least one active `CHURCH_ADMIN`. Demoting or deactivating the last one is refused (`user.service.ts`), and the web members page disables those controls.
- Every create/update service runs the body through `pickFields(data, EDITABLE_FIELDS)` (`utils/helpers.ts`), so `churchId`, `authorId`, `isFeatured` (staff only) and unknown keys are never written. List endpoints only sort by the fields in `SORTABLE_FIELDS`; anything else is a 400.
- Google OAuth (`routes/auth.routes.ts`): `/auth/google?source=mobile&redirect_uri=...` packs `source` and `redirect_uri` into the base64 OAuth `state`. The callback redirects to `<redirect_uri or churchconnect://auth/callback>?token=` for mobile, or to `${FRONTEND_URL}/auth/callback?token=` for web. The JWT travels in that URL, so `redirect_uri` is checked in both steps against a URL-scheme allowlist (`config.mobileRedirectSchemes`, env `MOBILE_REDIRECT_SCHEMES`). It defaults to `churchconnect`, and also allows `exp`/`exps` in development. The web redirect never takes a URL from the request.
- Clients build the OAuth URL as `${API_BASE}/auth/google`, where the base already ends in `/api/v1`. Don't append `/api/v1` again.
- Password-reset emails link to `${FRONTEND_URL}/reset-password?token=`. On Android that link opens the app through App Links: the intent filter is in `mobile-app/app.json`, and `/.well-known/assetlinks.json` is served from the web app's env vars `ANDROID_CERT_SHA256` / `ANDROID_APP_PACKAGE` (`web-frontend/src/lib/assetlinks.ts`). The host `church-connect-platform.vercel.app` is hardcoded in `app.json` and in the mobile `linking` prefixes (`mobile-app/src/navigation/linking.ts`).
- Mobile OAuth uses `WebBrowser.openAuthSessionAsync`, with a `Linking` URL listener as a fallback. It only works in dev or production builds, not in Expo Go.
- `.normalizeEmail()` was deliberately removed from the `assign-to-church` validator because it changed Gmail addresses and broke user lookups. Don't add it back to lookup-by-email validators.

### Schema changes and seed

Edit `backend/prisma/schema.prisma`, run `npm run prisma:migrate` to create a migration in `prisma/migrations/`, and commit the migration. Production applies migrations with `prisma migrate deploy` during the Render build. Events support recurrence: a series shares a group id and is deleted through `DELETE /events/series/:groupId`.

`prisma/seed.ts` uses `upsert` throughout, so it is safe to re-run. It has already been run against production. It creates the "Grace Community Church" church (slug `grace-community`) and sample users for each role.

## Frontend architecture (web and mobile)

The two clients mirror each other:

- An axios instance (`web-frontend/src/lib/api.ts`, `mobile-app/src/services/api.ts`) attaches the JWT Bearer token and clears auth on 401.
  - Web reads its base URL from `NEXT_PUBLIC_API_BASE` (default `http://localhost:5000/api/v1`) and keeps the token in the Zustand auth store.
  - Mobile keeps the token in `expo-secure-store` (`auth_token`). Its base URL is `EXPO_PUBLIC_DEV_API_URL` (falling back to a hardcoded LAN IP) when `__DEV__`, otherwise the hardcoded Render production URL. Release builds never read the env var.
- `auth.store.ts` holds the user and their `church`. `theme.store.ts` holds dark mode.
- **Per-church theming**: the church's `primaryColor` / `secondaryColor` / `logoUrl` drive the UI theme. Web uses `providers/ThemeProvider.tsx` with `useThemeStore.refresh()` reading from the auth store. Mobile uses `hooks/useChurchTheme.ts`, which builds a Paper MD3 theme. Brand colours come from these hooks and stores. Don't hardcode them.
- Web: App Router pages under `src/app/<feature>/page.tsx`, wrapped by `components/layout/AppShell.tsx`, which handles the auth and unassigned redirects. shadcn components are in `components/ui`, configured in `components.json`. A page that calls `useSearchParams()` needs a `<Suspense>` boundary: keep `page.tsx` as a server wrapper and put the client logic in a separate `'use client'` component, as `reset-password/` does with `ResetPasswordForm.tsx`.
- Mobile: all navigation lives in `src/navigation/AppNavigator.tsx`. Its root stack picks one of three branches: `Auth` (no token), `UnassignedRoot` (token but no churchId) or `MainRoot` (bottom tabs, where `More` opens a stack with Members, Settings, Church Settings, Manage Members (church admins) and All Churches / ChurchForm (super admin), mirroring web `/admin/*`). Screens are in `src/screens/`.
- Mobile dark mode: screens read `isDark` from `useThemeStore` and style with `getColors(isDark)` from `src/theme/colors.ts`, or with the `useAppTheme` hook. Dark mode is persisted in AsyncStorage, and auth data (`auth_token`, `auth_user`, `auth_church`) in SecureStore.
- Creating events is limited to `CHURCH_ADMIN`, `PASTOR` and `LEADER` on the backend (`authorize`) and on both clients. `SUPER_ADMIN` deliberately cannot manage events.
- Announcements can be created by `CHURCH_ADMIN`, `PASTOR`, `LEADER` and `SUPER_ADMIN`. A super admin's announcement is **app-wide**: it is stored with `churchId = null`, and every church's list includes it once it's published and live (`announcement.repository.ts`). Only super admins see app-wide drafts, and only super admins can edit or delete app-wide announcements. Both clients show an "All churches" badge on them. Deleting a church is refused with a 400 while one of its members authored an app-wide announcement, because the author key is `ON DELETE RESTRICT`.
- Prayers and testimonies can be created by any church member.

## Tests

Run `npm test` at the root for all three apps, or `npm test` inside one app.
- `backend/tests/`: Jest and Supertest against a throwaway embedded Postgres. Global setup migrates it, `helpers/fixtures.ts` builds a two-church world, and the setup files switch off the rate limiter and email. Details are in `backend/tests/README.md`.
- `web-frontend/tests/`: Vitest and Testing Library with the API mocked.
- `mobile-app/__tests__/`: jest-expo and React Native Testing Library with the API mocked.
- Tests named `[#N] …` encode behaviour the user has decided on. Many of them fail until the matching fix lands. Make them pass by changing `src`, not by editing the test. `it.todo` marks behaviour still waiting on a decision.

## Deployment

| Part | Host | Deploys |
|---|---|---|
| Backend | Render (free tier), root dir `backend` | Auto on push to `main`. Build: `npm install && npm run build && npx prisma generate && npx prisma migrate deploy`. Start: `node dist/server.js` |
| Database | Neon PostgreSQL | via backend `DATABASE_URL` |
| Web | Vercel, root dir `web-frontend` | Auto on push to `main` |
| Mobile | EAS | `npx eas-cli build --profile preview --platform android` builds an APK. `npx eas-cli update --branch preview --message "..."` pushes a JS-only OTA update |

- Production URLs: API `https://church-connect-api-qylf.onrender.com/api/v1`, web `https://church-connect-platform.vercel.app`. An external cron pings `/health` every 14 minutes to stop the free Render instance from sleeping.
- Render's production build needs the `@types/*` packages and `ts-node`, so they are in backend `dependencies` on purpose. Don't move them to `devDependencies`.
- The backend runs `trust proxy` so rate limiting sees real client IPs behind Render. In development CORS allows only localhost:3000/5173. Elsewhere it reads `CORS_ORIGIN` (comma-separated).
- Google OAuth callbacks registered in Google Cloud: the localhost and Render `/api/v1/auth/google/callback` URLs, plus `churchconnect://auth/callback`.
- `.github/workflows/eas-update.yml` exists but is empty.

### Env var inconsistencies (verify before relying on them)

- Web code reads `NEXT_PUBLIC_API_BASE` and falls back to localhost. Older notes say Vercel sets `NEXT_PUBLIC_API_URL`. If only the latter is set, production silently uses the fallback.
- Mobile login and register screens read `EXPO_PUBLIC_API_URL` for OAuth, but `src/services/api.ts` ignores it: it reads `EXPO_PUBLIC_DEV_API_URL` in development only and hardcodes the production URL.

## Status

The mobile app has not yet been tested against the hosted Render backend. Features not started: push notifications, media uploads beyond church logos, in-app messaging and a sermon library.

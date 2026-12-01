# Church Connect: Web Frontend

The website for church members and admins. Built with Next.js 16 (App Router), React 19, Tailwind CSS v4 and shadcn/ui. It talks to the [backend API](../backend/README.md) and has no database or secrets of its own.

- Local URL: http://localhost:3000

Go back to the [main README](../README.md) for the overall setup order. The backend must be running for the website to work.

> **Shortcut:** `npm run setup:local` at the repository root writes `.env.local` and starts the website together with the backend ([main README → One-command local setup](../README.md#3-one-command-local-setup-recommended)).

---

## 1. Install

Requires Node.js 20.9 or later.

```bash
cd web-frontend
npm install
cp .env.example .env.local     # Windows PowerShell: Copy-Item .env.example .env.local
```

---

## 2. Environment variables

| Variable | Local value | Production value | What it does |
|---|---|---|---|
| `NEXT_PUBLIC_API_BASE` | `http://localhost:5000/api/v1` | `https://<your-api>.onrender.com/api/v1` | URL of the backend API, **including `/api/v1`**, with no trailing slash. Also used to build the URL of uploaded church logos |
| `ANDROID_CERT_SHA256` | leave empty | the app's SHA-256 signing fingerprint(s), comma-separated | Optional. Lets password-reset links open the Android app. See [mobile-app/README.md → Password-reset links open the app](../mobile-app/README.md#password-reset-links-open-the-app-android-app-links) |
| `ANDROID_APP_PACKAGE` | leave empty | `com.yourcompany.churchconnect` | Optional. The app's package name for the same file; this is the default |

The two `ANDROID_*` variables are server-side only. They fill in `/.well-known/assetlinks.json`, served by `src/app/app-links/assetlinks/route.ts` through a rewrite in `next.config.ts`. With no fingerprint the file is `[]` and reset links just open the website.

Notes:
- The variable name is exactly `NEXT_PUBLIC_API_BASE`. Some older notes call it `NEXT_PUBLIC_API_URL`, which the code does **not** read. If it's missing, the site silently falls back to `http://localhost:5000/api/v1`.
- `NEXT_PUBLIC_*` values are baked into the JavaScript **at build time**. After changing one, restart `npm run dev` locally, or **redeploy** on Vercel. Saving the variable isn't enough.
- Never put secrets in a `NEXT_PUBLIC_*` variable, because anyone can read it in the browser.
- `next-auth` is installed but not used. Login is handled by the backend's JWT, so no `NEXTAUTH_*` variables are needed.

---

## 3. Run and build

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload on http://localhost:3000 |
| `npm run build` | Production build into `.next/`. Also checks TypeScript, so run it before pushing to catch errors Vercel would hit |
| `npm start` | Serves the production build (run `npm run build` first) |
| `npm run lint` | ESLint |

From the repository root, `npm run dev:all` starts the backend and this site together.

Log in with a seeded account. See [backend/README.md → seed](../backend/README.md#load-sample-data-seed).

### Testing

| Command | What it does |
|---|---|
| `npm test` | Runs the whole test suite once (Vitest + Testing Library in jsdom). No backend or network needed |
| `npm run test:watch` | Same, re-running on file changes |
| `npx vitest run tests/app/events` | Runs one folder or file |
| `npm run typecheck` | `tsc --noEmit` over the app and the tests |

Tests live in `tests/`, mirroring `src/` (they can't go in `src/app`, where Next would treat them as routes). What they cover:

- `lib/api.ts`: default base URL, `Authorization: Bearer` from the auth store, logout on 401 only.
- Stores: auth set/logout/sessionStorage persistence; theme defaults, `refresh()` from the church, dark mode toggle and persistence.
- Layout: `AppShell` redirects (`/login`, `/unassigned`), sidebar admin sections by role, `ThemeProvider` CSS variables.
- Auth pages: login (incl. the Google URL not repeating `/api/v1`), register, forgot/reset password, `/auth/callback`, unassigned.
- Feature pages: announcements, prayers, testimonies, events (incl. recurrence payloads, edit/delete series), members, dashboard, settings (profile, church colours/logo), and the admin members/churches pages. Each checks that the list renders the backend's `{ success, data: { data, pagination } }` shape, that forms post the expected payload, and which roles see create/admin controls.

How it's wired: `vitest.config.mts` sets the `@/` alias and jsdom. `tests/setup.ts` mocks `next/navigation`, `next/link` and `react-hot-toast` for every test. Page tests mock `@/lib/api` with `tests/mocks/api.ts`, so nothing hits the network. Use `loginAs(role)` from `tests/utils/auth.ts` to set the logged-in user.

Tests tagged `[#N]` (for example `[#15]`) describe agreed behaviour awaiting a fix and fail until it lands.

---

## 4. How it fits together

```
src/
├── app/                 # One folder per page (App Router): login, dashboard, events, prayers, ...
│   ├── admin/           # Admin pages: churches (super admin), members/role assignment (church admin)
│   ├── auth/callback/   # Receives ?token= after Google sign-in
│   └── unassigned/      # Shown to users who aren't in a church yet
├── components/
│   ├── layout/          # AppShell (login/church redirects), sidebar, header
│   └── ui/              # shadcn/ui components
├── lib/
│   ├── api.ts           # axios instance: adds the login token, logs out on 401
│   └── stores/          # Zustand: auth (user, church, token) and theme (colours, dark mode)
└── providers/           # ThemeProvider: applies the church's brand colours
```

- **Login:** the token from `/auth/login`, or from Google via `/auth/callback?token=`, is saved in the auth store and sent as `Authorization: Bearer <token>` on every request.
- **Church branding:** the logged-in user's church `primaryColor`, `secondaryColor` and `logoUrl` set the site's colours. Church admins change them on the Settings page.
- **Google sign-in button:** it links to `${NEXT_PUBLIC_API_BASE}/auth/google`. Don't add `/api/v1` again.
- **Adding shadcn components:** `npx shadcn@latest add <component>`. The configuration is in `components.json`.
- A page that uses `useSearchParams()` must be wrapped in `<Suspense>`, or `next build` fails. See `app/reset-password/` for the pattern: the server `page.tsx` wraps the client `ResetPasswordForm.tsx`.

---

## 5. Deploying to Vercel

[Vercel](https://vercel.com) hosts the website. The free Hobby plan is enough.

1. Deploy the backend first, so you know its URL. See [backend/README.md → Render](../backend/README.md#9-deploying-to-render).
2. Sign in to Vercel with GitHub → **Add New → Project** → import the repository.
3. Settings:

   | Setting | Value |
   |---|---|
   | Root Directory | `web-frontend` (select **Edit** next to it) |
   | Framework Preset | Next.js (detected automatically) |
   | Build / Output / Install commands | leave the defaults |

4. **Environment Variables:** add `NEXT_PUBLIC_API_BASE` = `https://<your-api>.onrender.com/api/v1`. Optionally add `ANDROID_CERT_SHA256` (and `ANDROID_APP_PACKAGE`) so reset links open the Android app. You can do this later; see section 2.
5. Select **Deploy**. Vercel gives you a URL such as `https://<project>.vercel.app`.
6. **Go back to Render** and set `FRONTEND_URL` and `CORS_ORIGIN` to that exact URL, with no trailing slash. Add it to **Authorised JavaScript origins** in Google Cloud too. See [backend/README.md → Google](../backend/README.md#5-google-sign-in-oauth).

From then on, **every push to `main` redeploys the site automatically**. Pull requests and other branches get their own preview URLs. Previews can't call the API unless you add their URLs to `CORS_ORIGIN`.

### Troubleshooting

| Symptom | Fix |
|---|---|
| Deployed site calls `localhost:5000` | `NEXT_PUBLIC_API_BASE` isn't set on Vercel or is misspelled. Fix it, then **Redeploy** |
| CORS error | `CORS_ORIGIN` on Render doesn't exactly match the Vercel URL |
| Build fails with "useSearchParams() should be wrapped in a suspense boundary" | See the Suspense note in section 4 |
| First load is slow, then works | The free Render backend was asleep. See [Keep-alive](../backend/README.md#keep-alive) |
| Google sign-in returns to the wrong site | `FRONTEND_URL` on Render is wrong |

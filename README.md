# Church Connect

Church Connect is a multi-church management platform. Each church gets its own announcements, prayer requests, testimonies, events and member list, branded with the church's own colours and logo.

The repository holds three separate applications:

| Folder | What it is | Tech | Hosted on |
|---|---|---|---|
| [`backend/`](backend/README.md) | REST API that everything talks to | Node.js, Express 5, TypeScript, Prisma, PostgreSQL | Render, with the database on Neon |
| [`web-frontend/`](web-frontend/README.md) | Website for members and admins | Next.js 16, React 19, Tailwind, shadcn/ui | Vercel |
| [`mobile-app/`](mobile-app/README.md) | Android and iOS app | Expo 54, React Native, React Native Paper | EAS (Expo Application Services) |

This file gets everything running on your own computer. Each folder's README covers that app in full detail: every environment variable, every external service and deployment.

```
                ┌──────────────┐
  Browser ────▶ │ web-frontend │ ──┐
                └──────────────┘   │   HTTPS + JWT    ┌─────────┐     ┌────────────┐
                                   ├────────────────▶ │ backend │ ──▶ │ PostgreSQL │
                ┌──────────────┐   │   /api/v1/...    └─────────┘     └────────────┘
  Phone ──────▶ │  mobile-app  │ ──┘                    │    │
                └──────────────┘                         │    └──▶ Redis (optional)
                                                         └──▶ Google OAuth, SMTP email
```

---

## 1. Install the prerequisites

Install these once per computer.

| Tool | Version | Needed for | Get it |
|---|---|---|---|
| **Node.js** | 20 LTS or 22 LTS (20.9 at least) | All three apps | https://nodejs.org (npm comes with it) |
| **Git** | any recent | Cloning | https://git-scm.com |
| **Docker Desktop** | any recent | Running PostgreSQL (and optionally Redis) locally | https://www.docker.com/products/docker-desktop |
| **Android Studio** | latest | Only to run the mobile app on an Android emulator or build locally | https://developer.android.com/studio |
| **Xcode** (macOS only) | latest | Only to run the mobile app on an iOS simulator | Mac App Store |

Check them:
```bash
node -v      # v20.x or v22.x
npm -v
git --version
docker -v
```

> **No Docker?** You can install PostgreSQL 16 directly, or use a free cloud database from [Neon](https://neon.tech). See [backend/README.md → Database](backend/README.md#3-database-postgresql).

Accounts you'll only need for the online parts:
- **Google Cloud**: only for "Sign in with Google". Everything else works without it.
- **Mailtrap** or a **Gmail** account: only for password-reset emails.
- **Neon, Render, Vercel and Expo**: only for deploying.

---

## 2. Get the code

```bash
git clone <your-repo-url> church-connect-platform
cd church-connect-platform
```

Install the dependencies. Each app has its own, so run `npm install` in all four places:

```bash
npm install                        # root (only installs the "concurrently" helper)
cd backend      && npm install && cd ..
cd web-frontend && npm install && cd ..
cd mobile-app   && npm install && cd ..
```

---

## 3. Quick start: run everything locally

### Step 1: Start the database

From the repository root:
```bash
docker compose up -d
```
This starts three containers defined in `docker-compose.yml`:

| Container | Port | Used? |
|---|---|---|
| `church_connect_db` (PostgreSQL 16) | 5432 | **Yes, required** |
| `church_connect_redis` (Redis 7) | 6379 | Optional. The API only uses it if you set `REDIS_URL` |
| `church_connect_storage` (MinIO) | 9000 / 9001 | Not used by the code yet. Safe to ignore |

Check that they're running: `docker ps`.

### Step 2: Configure and start the backend

```bash
cd backend
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
```
The defaults in `.env.example` already match the Docker database, so this works without editing anything. Then:

```bash
npx prisma migrate deploy     # creates all the tables
npx prisma generate           # generates the database client
npm run prisma:seed           # adds a sample church and users
npm run dev                   # starts the API on http://localhost:5000
```

Check it at http://localhost:5000/health. You should see `"status":"healthy"`.

### Step 3: Configure and start the website

In a new terminal:
```bash
cd web-frontend
cp .env.example .env.local    # Windows PowerShell: Copy-Item .env.example .env.local
npm run dev                   # http://localhost:3000
```

Open http://localhost:3000 and log in with one of the seeded accounts. They're printed in the terminal when you run the seed, and they're also in `backend/prisma/seed.ts`:

| Role | Email |
|---|---|
| Super admin (manages all churches) | `superadmin@churchconnect.com` |
| Church admin | `admin@gracecommunity.org` |
| Member | `john@example.com` |
| Leader | `jane@example.com` |

> Shortcut: once both apps are configured, `npm run dev:all` from the repository root starts the backend and the website together.

### Step 4: Run the mobile app (optional)

The mobile app needs extra setup: your computer's network IP, plus an emulator or a phone. Follow [mobile-app/README.md](mobile-app/README.md).

---

## 4. Where keys and secrets go

None of these files are committed to git (they're in `.gitignore`). Each app has a `.env.example` to copy from.

| File | Holds | Details |
|---|---|---|
| `backend/.env` | Database URL, JWT secrets, Google OAuth client ID and secret, SMTP email login, Redis URL | [backend/README.md → Environment variables](backend/README.md#2-environment-variables) |
| `web-frontend/.env.local` | The API's URL | [web-frontend/README.md](web-frontend/README.md#2-environment-variables) |
| `mobile-app/.env` | The API's URL (used for Google sign-in) | [mobile-app/README.md](mobile-app/README.md#2-configure-the-api-address) |

In production, the same values go in the **Render** and **Vercel** dashboards instead of files.

Optional features and where to set them up:

| Feature | Without it | To set it up |
|---|---|---|
| Sign in with Google | The button fails. Email and password login still works | [backend/README.md → Google sign-in](backend/README.md#5-google-sign-in-oauth) |
| Password-reset emails | The reset request fails to send | [backend/README.md → Email](backend/README.md#6-email-password-reset) |
| Redis | Logout doesn't revoke tokens immediately; they expire after `JWT_EXPIRES_IN` | [backend/README.md → Redis](backend/README.md#4-redis-optional) |

---

## 5. Deploying to production

Deploy in this order, because each step needs a URL from the one before it:

1. **Database on Neon**: create it and copy the connection string. See [backend/README.md → Neon](backend/README.md#neon-production-database).
2. **Backend on Render**: paste in the Neon connection string and deploy. Note the API URL Render gives you. See [backend/README.md → Deploying to Render](backend/README.md#9-deploying-to-render).
3. **Google sign-in**: add the Render callback URL in Google Cloud. See [backend/README.md → Google sign-in](backend/README.md#5-google-sign-in-oauth).
4. **Website on Vercel**: set the API URL, deploy, then put the Vercel URL back into Render's `FRONTEND_URL` and `CORS_ORIGIN`. See [web-frontend/README.md → Deploying to Vercel](web-frontend/README.md#5-deploying-to-vercel).
5. **Mobile app on EAS**: point it at the Render API and build an APK. See [mobile-app/README.md → Building with EAS](mobile-app/README.md#6-building-with-eas).
6. **Optional: reset links open the app.** Copy the app's signing fingerprint from `npx eas-cli credentials` into `ANDROID_CERT_SHA256` on Vercel, redeploy, then rebuild the APK. Without this, reset links open the website. See [mobile-app/README.md → Password-reset links open the app](mobile-app/README.md#password-reset-links-open-the-app-android-app-links).

### Updating an existing deployment

If you already deployed an earlier version, here's what the latest changes need from you:

| Change | What you do |
|---|---|
| Logout now revokes tokens in the database (new `revoked_tokens` table) | Nothing. Render runs `prisma migrate deploy` on the next push |
| Only the super admin can create churches; sign-up never joins a church | Nothing. New users wait on the "unassigned" screen until an admin adds them |
| Lists load 20 at a time; `?limit=` is capped at 200 | Nothing on the servers. Publish the mobile JS with `npx eas-cli update` (or rebuild) so the app pages too |
| Reset links can open the Android app | Follow step 6 above. This one **needs a new APK build**, because `app.json` changed |

You don't need your own domain name. The free `*.onrender.com` and `*.vercel.app` addresses work for everything, including Google sign-in. If you add a domain later, update the URLs in the places listed in [backend/README.md → Changing URLs](backend/README.md#10-changing-urls-or-adding-a-custom-domain).

After the first setup, both Render and Vercel redeploy automatically whenever you push to `main`.

---

## 6. Running the tests

Each app has its own automated tests. None of them need the backend running, a database or any keys.

```bash
npm test                # from the repository root: backend, then web, then mobile
npm run test:backend    # just one app (also test:web, test:mobile)
```

| App | What's tested | Details |
|---|---|---|
| Backend | Every API endpoint against a real throwaway PostgreSQL that starts automatically: permissions, church isolation, validation, recurring events, password reset, uploads, rate limits | [backend/tests/README.md](backend/tests/README.md) |
| Web | Stores, API client, login/redirect logic and each page, with the API mocked | [web-frontend/README.md](web-frontend/README.md#testing) |
| Mobile | Stores, API client, navigation and each screen, with the API mocked | [mobile-app/README.md](mobile-app/README.md#8-testing) |

Run them before pushing to `main`, because a push deploys straight to Render and Vercel.

---

## 7. Common problems

| Symptom | Cause and fix |
|---|---|
| `Can't reach database server at localhost:5432` | Docker isn't running. Start Docker Desktop, then run `docker compose up -d` |
| Port 5432 or 5000 already in use | Another PostgreSQL or app is using it. Stop it, or change the port in `docker-compose.yml` / `PORT` |
| Website shows "Network Error" | The backend isn't running, or `NEXT_PUBLIC_API_BASE` in `web-frontend/.env.local` is wrong. Restart `npm run dev` after changing `.env.local` |
| CORS error in the browser console | In development the API only accepts `http://localhost:3000` and `:5173`. In production, `CORS_ORIGIN` on Render must exactly match the website's URL, with no trailing slash |
| Logged in but stuck on "not assigned to a church" | Expected for new sign-ups. A church admin must add the user through Members → assign by email |
| First request to Render takes ~50 seconds | The free tier sleeps after 15 minutes idle. See [backend/README.md → Keep-alive](backend/README.md#keep-alive) |
| `@prisma/client did not initialize yet` | Run `npx prisma generate` in `backend/` |

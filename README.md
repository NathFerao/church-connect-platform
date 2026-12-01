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

## 3. One-command local setup (recommended)

After cloning, run this one command from the repository root:

```bash
npm run setup:local
```

It needs only Node.js, plus Docker Desktop if you want it to run the database for you. It asks a few questions, waits for each answer, and then does everything else:

1. Checks Node.js, npm and Docker.
2. Asks for the details it needs (the answer in `[brackets]` is the default, so press Enter to accept it):
   - **Database:** a Docker container (recommended), or a PostgreSQL server already installed on your computer (host, port, user, password, database name). The database is created if it doesn't exist.
   - **Redis** (Docker only, optional).
   - **Sample data:** a sample church and a login for every role.
   - **Google sign-in** (optional): client ID and secret. It shows the URLs to register in Google Cloud.
   - **Email for password resets** (optional): Mailtrap, Gmail or any SMTP server.
   - **Mobile app:** a phone with Expo Go (it detects your computer's network address), an Android emulator, an iOS simulator (macOS only), or no mobile app.
3. Writes `backend/.env`, `web-frontend/.env.local` and `mobile-app/.env`. It generates a random `JWT_SECRET`, and keeps any other values already in those files.
4. Runs `npm install` in each app.
5. Starts the database, creates the tables (`prisma migrate deploy`) and loads the sample data.
6. Starts the backend (port 5000) and the website (port 3000), waits until both respond, opens http://localhost:3000/login in your browser and prints the sample logins. If you chose a mobile target, Expo then starts and shows a QR code.

Press **Ctrl+C** to stop everything.

| Command | What it does |
|---|---|
| `npm run setup:local` | Full setup, then starts everything. On later runs it shows your saved answers and asks whether to reuse them. Run it again after `git pull` to pick up new packages and migrations |
| `npm run start:local` | Skips the questions and installs. Starts the database (if it's in Docker), applies any new migrations and starts all the apps |
| `npm run setup:local -- --reconfigure` | Asks every question again, for example to switch databases or change the phone's network address |
| `npm run setup:local -- --no-start` | Sets everything up but doesn't start the apps |
| `npm run setup:local -- --no-open` | Doesn't open the browser |

Your answers are saved in `.local-setup.json` and the three env files. All of them are git-ignored.

**What it can't do for you:**
- **Install Node.js, Docker Desktop, PostgreSQL, Android Studio or Xcode.** Install them yourself (section 1). If Docker is installed but not running, the script asks you to start it and waits.
- **Open the Windows firewall** for a phone. The phone has to reach your computer on ports 5000 (API) and 8081 (Expo). Allow Node.js on private networks when Windows asks. To check, open `http://<your-computer-IP>:5000/health` in the phone's browser.
- **Google sign-in on the mobile app against your local backend.** Google won't redirect to a LAN address, so this only works against the hosted API (see [mobile-app/README.md → Google sign-in](mobile-app/README.md#5-google-sign-in-on-mobile)). Email and password login works everywhere.
- **Expo Go version:** the Expo Go app in the stores only supports the newest Expo SDK. This project uses SDK 54. If Expo Go says the project is incompatible, install the matching Expo Go from https://expo.dev/go. Android emulators get the right version automatically. Or use a development build ([mobile-app/README.md → Option B](mobile-app/README.md#option-b-development-build-full-app-including-google-sign-in)).

| Problem | Fix |
|---|---|
| "Port 5432 is already used by another program" | A PostgreSQL installed on your computer is using the port Docker needs. Stop it, or run `npm run setup:local -- --reconfigure` and choose "PostgreSQL already installed" |
| "Port 5000 / 3000 is already in use" | A previous run is still going. Close that terminal (or stop the process) and run the command again |
| "Creating the tables failed" | Wrong database details, or the user can't create databases. Run with `--reconfigure` and re-enter them |
| Phone shows "Network Error" | Wrong network address (run `--reconfigure` and pick the Wi-Fi one), the phone is on a different Wi-Fi, or the firewall is blocking port 5000 |

The rest of this README explains the same steps done by hand.

---

## 4. Manual setup: install the dependencies

Install the dependencies. Each app has its own, so run `npm install` in all four places:

```bash
npm install                        # root (only installs the "concurrently" helper)
cd backend      && npm install && cd ..
cd web-frontend && npm install && cd ..
cd mobile-app   && npm install && cd ..
```

---

## 5. Manual setup: run everything locally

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

## 6. Where keys and secrets go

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

## 7. Deploying to production

Deploy in this order, because each step needs a URL from the one before it:

1. **Database on Neon**: create it and copy the connection string. See [backend/README.md → Neon](backend/README.md#neon-production-database).
2. **Backend on Render**: paste in the Neon connection string and deploy. Note the API URL Render gives you. See [backend/README.md → Deploying to Render](backend/README.md#9-deploying-to-render).
3. **Google sign-in**: add the Render callback URL in Google Cloud. See [backend/README.md → Google sign-in](backend/README.md#5-google-sign-in-oauth).
4. **Website on Vercel**: set the API URL, deploy, then put the Vercel URL back into Render's `FRONTEND_URL` and `CORS_ORIGIN`. See [web-frontend/README.md → Deploying to Vercel](web-frontend/README.md#5-deploying-to-vercel).
5. **Mobile app on EAS**: point it at the Render API and build an APK. See [mobile-app/README.md → Building with EAS](mobile-app/README.md#6-building-with-eas).
6. **Optional: reset links open the app.** Copy the app's signing fingerprint from `npx eas-cli credentials` into `ANDROID_CERT_SHA256` on Vercel, redeploy, then rebuild the APK. Without this, reset links open the website. See [mobile-app/README.md → Password-reset links open the app](mobile-app/README.md#password-reset-links-open-the-app-android-app-links).

### Production setup assistant

```bash
npm run setup:prod
```

A one-command production deploy isn't possible. Creating the Neon database, the Render service (Render has to be connected to GitHub in its dashboard), the Vercel project, the Google OAuth client (Google has no API for creating one) and the Expo account all happen in those services' own dashboards. So production keeps the steps above. This assistant fills in the values for you:

- It asks once for the Neon connection string, the Render and Vercel URLs (leave either blank if you don't have it yet), and optionally Google sign-in, email and the Android signing fingerprint.
- It generates a production `JWT_SECRET`.
- It prints, in deploy order: the Render settings and env vars (paste them into Render's **Add from .env**), the Vercel env vars, the Google Cloud URIs, and which mobile files need the new URLs (only when they differ from the current deployment) along with the EAS commands.
- Optionally, it saves all of that to `production-setup.local.txt`. The file is git-ignored but contains secrets, so delete it afterwards.
- Optionally, it creates the tables in the Neon database and loads the starter accounts. A brand-new database needs this for its first super admin. The seeded passwords are public, so change them straight away.

It never deploys anything or changes any source files. The existing deployment doesn't need it: pushing to `main` keeps redeploying as before.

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

## 8. Running the tests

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

## 9. Common problems

| Symptom | Cause and fix |
|---|---|
| `Can't reach database server at localhost:5432` | Docker isn't running. Start Docker Desktop, then run `docker compose up -d` |
| Port 5432 or 5000 already in use | Another PostgreSQL or app is using it. Stop it, or change the port in `docker-compose.yml` / `PORT` |
| Website shows "Network Error" | The backend isn't running, or `NEXT_PUBLIC_API_BASE` in `web-frontend/.env.local` is wrong. Restart `npm run dev` after changing `.env.local` |
| CORS error in the browser console | In development the API only accepts `http://localhost:3000` and `:5173`. In production, `CORS_ORIGIN` on Render must exactly match the website's URL, with no trailing slash |
| Logged in but stuck on "not assigned to a church" | Expected for new sign-ups. A church admin must add the user through Members → assign by email |
| First request to Render takes ~50 seconds | The free tier sleeps after 15 minutes idle. See [backend/README.md → Keep-alive](backend/README.md#keep-alive) |
| `@prisma/client did not initialize yet` | Run `npx prisma generate` in `backend/` |

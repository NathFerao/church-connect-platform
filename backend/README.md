# Church Connect: Backend API

The REST API used by the website and the mobile app. Built with Node.js, Express 5, TypeScript and Prisma on PostgreSQL.

- Local URL: `http://localhost:5000/api/v1`
- Health check: `GET /health` (outside `/api/v1`)

Go back to the [main README](../README.md) for the overall setup order.

> **Shortcut:** `npm run setup:local` at the repository root writes `.env`, installs packages, creates the tables, seeds the database and starts everything ([main README → One-command local setup](../README.md#3-one-command-local-setup-recommended)). For production, `npm run setup:prod` prints the Render env vars for you ([main README → Production setup assistant](../README.md#production-setup-assistant)). The sections below cover the same things by hand.

---

## 1. Install

Requires Node.js 20 or 22 and a PostgreSQL database (section 3).

```bash
cd backend
npm install
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
```

---

## 2. Environment variables

All configuration comes from `backend/.env` locally, or the **Environment** tab on Render in production. `.env` is git-ignored, so never commit it.

### Required

| Variable | Example | What it does |
|---|---|---|
| `DATABASE_URL` | `postgresql://<user>:<password>@<host>:5432/<database>?schema=public` | PostgreSQL connection string. `.env.example` already has the value for the Docker database. See section 3 |
| `JWT_SECRET` | 96 random hex characters | Signs login tokens. **Must** be long and random in production; anyone who knows it can log in as anyone. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `NODE_ENV` | `development` / `production` | Controls logging, CORS and rate limits |

### Usually set

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `5000` | Port the API listens on |
| `API_VERSION` | `v1` | URL prefix, as in `/api/v1` |
| `API_URL` | `http://localhost:5000/api/v1` | The API's own public URL. **Google sign-in builds its callback URL from this** (`${API_URL}/auth/google/callback`), so it must be correct in production |
| `FRONTEND_URL` | `http://localhost:3000` | The website's URL. Used for password-reset links and the redirect after Google sign-in on the web |
| `CORS_ORIGIN` | `http://localhost:3000` | **Production only.** Comma-separated website origins allowed to call the API, with no trailing slash. In development, `localhost:3000` and `localhost:5173` are always allowed and this value is ignored |
| `JWT_EXPIRES_IN` | `7d` | How long a login lasts |

### Optional features

| Variable(s) | Feature | Section |
|---|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Sign in with Google. Turned off automatically if either is empty | 5 |
| `MOBILE_REDIRECT_SCHEMES` | URL schemes the mobile app may receive its login token on. Default `churchconnect`, plus `exp,exps` in development | 5 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Password-reset emails | 6 |
| `REDIS_URL` (or `REDIS_HOST` / `REDIS_PORT`) | Immediate token revocation on logout | 4 |
| `RATE_LIMIT_WINDOW_MS` | Rate-limit window, default 15 minutes. Limits are 500 requests per window in production (20 failed logins), and requests from localhost aren't limited in development | n/a |
| `MAX_FILE_SIZE` | Upload size limit in bytes (default 10 MB) | n/a |

---

## 3. Database (PostgreSQL)

The schema is defined in `prisma/schema.prisma`. Migrations, the SQL that builds the tables, are in `prisma/migrations/`.

### Option A: Docker (recommended for local development)

From the **repository root**:
```bash
docker compose up -d
```
This creates PostgreSQL 16 on `localhost:5432` with the database `church_connect`. Its user and password are set in `docker-compose.yml` (`POSTGRES_USER` / `POSTGRES_PASSWORD`), and the `DATABASE_URL` in `.env.example` already matches them, so you don't need to change anything.

Data is kept in the `postgres_data` Docker volume, so it survives restarts. `docker compose down -v` deletes it.

### Option B: PostgreSQL installed directly

Install PostgreSQL 16, then create a user and database (choose your own password):
```sql
CREATE USER church_admin WITH PASSWORD '<choose-a-password>';
CREATE DATABASE church_connect OWNER church_admin;
```
and set `DATABASE_URL` in `.env` to `postgresql://church_admin:<that-password>@localhost:5432/church_connect?schema=public`.

### Neon (production database)

[Neon](https://neon.tech) provides free hosted PostgreSQL.

1. Sign up, then select **Create project**. Pick a region close to your Render region.
2. On the project dashboard, select **Connect** and copy the connection string. Prefer the **direct** (non-pooled) connection, because `prisma migrate` needs it. It looks like `postgresql://<user>:<password>@ep-xxxx.<region>.aws.neon.tech/neondb?sslmode=require`.
3. Use it as `DATABASE_URL` on Render. You can also put it in your local `.env` temporarily to run the seed against production. Treat it as a secret: it holds the database password.

### Create the tables

```bash
npx prisma migrate deploy   # applies every migration in prisma/migrations/
npx prisma generate         # generates the typed client into node_modules
```

### Load sample data (seed)

```bash
npm run prisma:seed
```
This creates the church **Grace Community Church** (slug `grace-community`), a super admin, a church admin and two members. The emails and passwords are printed in the terminal and are in `prisma/seed.ts`. The seed uses `upsert`, so running it again is safe.

> ⚠️ The seed passwords are public in this repository. If you seed a production database, log in and change them straight away, at least for the super admin.

### Changing the schema

1. Edit `prisma/schema.prisma`.
2. Run `npm run prisma:migrate`, which runs `prisma migrate dev`. Give the migration a name when asked. This creates a new folder in `prisma/migrations/`, applies it locally and regenerates the client.
3. Commit the new migration folder. Render applies it on the next deploy with `prisma migrate deploy`.

Use `npm run prisma:studio` to browse and edit the data in your browser.

---

## 4. Redis (optional)

Redis is not currently required for anything. Logged-out tokens are revoked in the database (the `revoked_tokens` table), so logout works without Redis. The connection code is kept for future use, such as a shared rate-limit store.

The API only connects to Redis when `REDIS_URL` is set, or `REDIS_HOST` is set to something other than `localhost`. If it can't connect after 3 tries, it carries on without it.

- **Local:** `docker compose up -d` already runs Redis. Add `REDIS_URL=redis://localhost:6379` to `.env`.
- **Production:** create a free database on [Upstash](https://upstash.com) and copy its `rediss://` connection URL from the Upstash dashboard into `REDIS_URL` on Render.

---

## 5. Google sign-in (OAuth)

### How it works

1. The website or app opens `GET /api/v1/auth/google`. The mobile app adds `?source=mobile&redirect_uri=churchconnect://auth/callback`.
2. The user signs in on Google's page.
3. Google sends them back to `GET /api/v1/auth/google/callback` on **this API**.
4. The API creates or links the user and issues a login token (JWT), then redirects:
   - **web** → `${FRONTEND_URL}/auth/callback?token=...`
   - **mobile** → `churchconnect://auth/callback?token=...`. Only URL schemes in `MOBILE_REDIRECT_SCHEMES` are accepted; anything else falls back to `churchconnect://auth/callback`.

Google only ever redirects to the API, so you only register the API's URLs with Google. You don't register the website or app URLs, and you don't need a custom domain.

### Setup in Google Cloud Console

1. Go to https://console.cloud.google.com and create a project (for example "Church Connect").
2. **APIs & Services → OAuth consent screen** (labelled "Google Auth Platform" in newer consoles):
   - User type: **External**.
   - Fill in the app name, support email and developer email.
   - Scopes: add `email`, `profile` and `openid`.
   - While the app is in **Testing** mode, only the Google accounts you add under **Test users** can sign in. Add yours, or select **Publish app** to allow anyone.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**. Use this type for the mobile app too, because the API does the sign-in.
   - **Authorised JavaScript origins:**
     - `http://localhost:3000`
     - `https://<your-site>.vercel.app`
   - **Authorised redirect URIs.** These must match `${API_URL}/auth/google/callback` exactly:
     - `http://localhost:5000/api/v1/auth/google/callback`
     - `https://<your-api>.onrender.com/api/v1/auth/google/callback`
   - Select **Create**, then copy the **Client ID** and **Client secret**.
4. Put them in `backend/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and in the same variables on Render. The client ID ends in `.apps.googleusercontent.com`. The secret is shown only once in Google Cloud; you can create a new one there if it's lost.
5. Restart the API.

**Common errors:**
- `redirect_uri_mismatch`: the callback URL in Google doesn't exactly match `${API_URL}/auth/google/callback`. Check `http` vs `https`, the `/api/v1` part, and trailing slashes.
- `Access blocked: app has not completed verification`: your account isn't in **Test users**. Add it or publish the app.
- Mobile Google sign-in can't use a **local** backend from a real phone, because Google only allows `localhost` (not `192.168.x.x`) as an http redirect. Test mobile Google sign-in against the deployed Render API.

---

## 6. Email (password reset)

"Forgot password" sends an email with a link to `${FRONTEND_URL}/reset-password?token=...`. The link is valid for 1 hour. Any SMTP provider works.

### Mailtrap (testing; recommended to start)
Mailtrap catches every email in a web inbox, and nothing reaches real people.
1. Sign up at https://mailtrap.io and open **Email Testing → Inboxes → My Inbox**.
2. Under **SMTP Settings**, copy the username and password into `SMTP_USER` and `SMTP_PASS`. The other values are already in `.env.example`: host `sandbox.smtp.mailtrap.io`, port `2525`, `SMTP_SECURE=false`.

### Gmail (sends real emails)
1. Turn on 2-Step Verification for the Google account.
2. Create an **App password** at https://myaccount.google.com/apppasswords.
3. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587` and `SMTP_SECURE=false`. Put the Gmail address in `SMTP_USER` and `SMTP_FROM`, and the 16-character app password, without spaces, in `SMTP_PASS`.

---

## 7. Running and building

| Command | What it does |
|---|---|
| `npm run dev` | Development server with auto-restart (nodemon + ts-node) on `PORT` |
| `npm run build` | Compiles TypeScript into `dist/` |
| `npm start` | Runs the compiled build (`node dist/server.js`). Run `npm run build` first |
| `npm run lint` / `npm run lint:fix` | ESLint |
| `npm run format` | Prettier on `src/` |
| `npm run prisma:migrate` | Create and apply a new migration (development) |
| `npm run prisma:generate` | Regenerate the Prisma client |
| `npm run prisma:seed` | Load sample data |
| `npm run prisma:studio` | Database browser |
| `npm test` | Runs the automated tests against a throwaway database (no setup needed). See [tests/README.md](tests/README.md) |
| `npm run typecheck` | TypeScript check of `src/` and `tests/` |

On startup you should see:
```
✓ Database connected
ℹ Redis not configured — skipping
✓ Server running on port 5000 in development mode
```

---

## 8. Project structure

```
src/
├── server.ts          # Starts the server, connects DB/Redis, graceful shutdown
├── app.ts             # Express setup: security headers, CORS, rate limit, routes
├── config/            # constants (env), database, redis, email, passport (Google)
├── routes/            # URL → validation → auth/role checks → controller
├── controllers/       # Read request, call service, send response
├── services/          # Business rules and permission checks
├── repositories/      # Database queries (Prisma)
├── middleware/        # auth, tenancy, validation, rate limiting, uploads, errors
└── utils/             # Error classes, response helpers, validators, logger
prisma/
├── schema.prisma      # Database schema
├── migrations/        # SQL migrations (commit these)
└── seed.ts            # Sample data (the one `npm run prisma:seed` uses)
```

Every response looks like `{ "success": true, "data": ..., "message": "..." }`. Every record belongs to a church, and users only see data from their own church (a `SUPER_ADMIN` can see all of them). Roles from highest to lowest: `SUPER_ADMIN`, `CHURCH_ADMIN`, `PASTOR`, `LEADER`, `MEMBER`.

---

## 9. Deploying to Render

[Render](https://render.com) hosts the API. The free tier is enough.

1. Push the repository to GitHub.
2. In Render: **New → Web Service** → connect your GitHub account → choose the repository.
3. Settings:

   | Setting | Value |
   |---|---|
   | Root Directory | `backend` |
   | Runtime | Node |
   | Branch | `main` |
   | Build Command | `npm install && npm run build && npx prisma generate && npx prisma migrate deploy` |
   | Start Command | `node dist/server.js` |
   | Instance Type | Free |
   | Health Check Path | `/health` (under Advanced) |

4. **Environment** tab: add these variables. Sections 2, 5 and 6 explain each value.

   | Variable | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `PORT` | `5000` |
   | `API_VERSION` | `v1` |
   | `DATABASE_URL` | Neon connection string |
   | `JWT_SECRET` | a new long random string (not the one you use locally) |
   | `JWT_EXPIRES_IN` | `7d` |
   | `API_URL` | `https://<your-api>.onrender.com/api/v1` |
   | `FRONTEND_URL` | `https://<your-site>.vercel.app` |
   | `CORS_ORIGIN` | `https://<your-site>.vercel.app` |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from Google Cloud |
   | `SMTP_*` | from Mailtrap or Gmail |
   | `NODE_VERSION` | optional, for example `22`, to pin the Node.js version |

   You won't know the Vercel URL until the website is deployed. Put a placeholder in for now and update it afterwards. Render redeploys when you save environment changes.
5. Select **Create Web Service**. Watch the deploy log. When it finishes, open `https://<your-api>.onrender.com/health`.
6. Seed the production database once, from your computer. Temporarily set `DATABASE_URL` in your local `.env` to the Neon URL, run `npm run prisma:seed`, then switch it back. Change the seeded passwords afterwards.

From then on, **every push to `main` redeploys the API automatically** and applies any new migrations.

> **Keep the `@types/*` packages and `ts-node` in `dependencies`** (not `devDependencies`) in `package.json`. The Render build needs them to compile TypeScript.

### Keep-alive
The free Render instance sleeps after 15 minutes without traffic, and the next request takes ~50 seconds to wake it up. To avoid this, create a free job at https://cron-job.org that requests `https://<your-api>.onrender.com/health` every 14 minutes.

### Uploaded files on Render
Church logos are saved to the server's local `uploads/` folder. On Render's free tier this disk is wiped on every deploy and restart, so **uploaded logos will disappear**. Re-upload them after a deploy. Moving uploads to cloud storage (S3, Cloudinary and so on) is planned.

---

## 10. Changing URLs or adding a custom domain

If the API or website URL changes (for example, you buy a domain), update all of these:

| Where | What |
|---|---|
| Render env | `API_URL`, `FRONTEND_URL`, `CORS_ORIGIN` |
| Google Cloud → Credentials | Authorised redirect URI (`<new API_URL>/auth/google/callback`) and JavaScript origin (new website URL) |
| Vercel env | `NEXT_PUBLIC_API_BASE` (then redeploy) |
| Mobile app | `mobile-app/.env` `EXPO_PUBLIC_API_URL` and the production URL in `mobile-app/src/services/api.ts`, then publish an update or rebuild |
| Mobile app (website domain only) | The host in `mobile-app/app.json` → `android.intentFilters` and the `linking` prefixes in `src/navigation/linking.ts`, then **rebuild** (not an OTA update). Set `ANDROID_CERT_SHA256` on the new Vercel project too. See [mobile-app/README.md → Password-reset links open the app](../mobile-app/README.md#password-reset-links-open-the-app-android-app-links) |

---
description: Implement a new feature or fix end to end on its own branch (questions, tests, code, verification, commit, push, PR). Never merges.
argument-hint: <describe the feature or fix>
disable-model-invocation: true
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git fetch:*), Bash(git pull:*), Bash(git switch:*), Bash(git checkout:*), Bash(git branch:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(git rev-parse:*), Bash(npm test:*), Bash(npm run:*), Bash(npx jest:*), Bash(npx vitest:*), Bash(npx tsc:*), Bash(gh pr create:*), Bash(gh pr view:*), Bash(gh auth status:*)
---

# /implement

You are implementing this request in the Church Connect repo:

<request>
$ARGUMENTS
</request>

If the request above is empty, ask the user to describe the feature or fix and stop until they answer.

Work through the phases below **in order**. Do not edit any file before Phase 3. Read `CLAUDE.md` first; its rules on architecture, multi-tenancy, roles, migrations and env vars apply to everything you write.

---

## Phase 0: Preflight (read-only)

1. Run `git status --porcelain` and `git rev-parse --abbrev-ref HEAD`.
   - If the working tree is **not clean**, stop. Show the user the changed files and ask whether to commit, stash or discard them. Never stash or discard their work on your own.
2. Run `git fetch origin` so later steps branch from the latest `main`.

## Phase 1: Understand and classify

1. Explore the code the request touches. Find the closest existing feature and use it as the pattern to copy (e.g. announcements, prayers, events): its route, controller, service, repository, schema model, web page and mobile screen.
2. Classify the work as exactly one of:
   - **API**: backend only (routes, services, Prisma schema, validation, permissions). No visible UI change.
   - **UI**: client only. It **must** be built in **both** `web-frontend/` and `mobile-app/`, with matching behaviour, unless the user explicitly says one client only.
   - **Both**: needs backend changes **and** UI in both clients. If a UI feature needs data or an action the API doesn't expose yet, it is Both.
3. Decide whether it is a **feature** or a **fix**. This sets the branch prefix (`feature/` or `fix/`).

## Phase 2: Questions before any change

Draft every question whose answer changes what you build, then ask them with `AskUserQuestion` (up to 4 per call; make more calls if needed). Each question must stand on its own, and should offer concrete options with your recommendation first. Typical topics, include only what is genuinely open:

- **Classification**: confirm API / UI / Both, and the feature/fix call.
- **Roles and permissions**: which of `SUPER_ADMIN`, `CHURCH_ADMIN`, `PASTOR`, `LEADER`, `MEMBER` can view / create / edit / delete. Author-only edits? Does `SUPER_ADMIN` get access (note the open question in CLAUDE.md)?
- **Data**: new fields or models, required vs optional, defaults, limits, what is editable after create, cascade behaviour, whether existing rows need a backfill.
- **Behaviour**: visibility rules, sorting, filtering, paging, edge cases, error messages.
- **UI**: where it lives on web (page/sidebar entry) and on mobile (which tab/stack), empty states, whether it appears on the dashboard/home.
- **Out of scope**: anything you plan to leave out.

Then post a short plan in chat: the classification, the files you expect to touch per app, any migration, and the tests you will write. Ask the user to confirm it (`AskUserQuestion`: "Proceed" / "Change something"). If the answers raise new questions, ask again. **Do not continue until the user confirms.**

## Phase 3: Create the branch

1. Build a short kebab-case slug from the request (max ~40 chars), e.g. `feature/event-reminders`, `fix/prayer-count-off-by-one`.
2. If that branch already exists locally or on origin, ask the user whether to reuse it or pick a new name.
3. Create it from the latest main: `git switch -c <branch> origin/main`.
4. Confirm with `git rev-parse --abbrev-ref HEAD`. All work from here on happens on this branch.

## Phase 4: Tests first

Write tests that describe the agreed behaviour **before** implementing it. Follow the existing conventions:

- **Backend** (`backend/tests/api/<resource>.test.ts`): Jest + Supertest using `api`, `bearer`, `createWorld`, `resetDb` from `tests/helpers/fixtures.ts` (two churches, one user per role, a super admin, an unassigned user). Cover: happy path, each role allowed and refused (403), unauthenticated (401), **church isolation** (church B can't see or change church A's data), validation errors (400), not found (404), and paging/sorting if it's a list. Add a row to the coverage table in `backend/tests/README.md` for a new file.
- **Web** (`web-frontend/tests/app/<feature>/...test.tsx`): Vitest + Testing Library with the API mocked via `tests/mocks/api.ts` and auth helpers in `tests/utils/auth.ts`. Cover rendering, role-based controls shown/hidden, the API calls made, and empty/error states.
- **Mobile** (`mobile-app/__tests__/screens/...test.tsx`): jest-expo + React Native Testing Library with `__tests__/helpers/apiMock.ts` and `fixtures.ts`. Cover the same behaviour as web.

Only write tests for the apps this classification touches (UI or Both means **both** web and mobile tests).

Run the new tests and confirm they **fail for the right reason** (missing feature, not a broken test). Commit them:
`test: add tests for <feature>`

## Phase 5: Implement

Make the smallest set of changes that delivers the agreed behaviour. Stay inside the feature: no unrelated refactors, formatting sweeps or drive-by fixes (mention any you notice in the final report instead).

Backend rules (from CLAUDE.md):
- Follow routes → controllers → services → repositories → Prisma. Mount under `/api/v1` in `routes/index.ts`.
- Validate with `express-validator` + `validate`; guard with `authenticate`, `authorize(...)`, and `requireChurch` for church-only routes.
- Scope every query by `req.churchId` and verify ownership in the service. Throw the `AppError` subclasses from `utils/errors.ts`.
- Run create/update bodies through `pickFields(data, EDITABLE_FIELDS)`; only sort by `SORTABLE_FIELDS`; use `parseQueryParams` for paging and return `paginatedResponse`.
- Declare literal-segment routes before `/:id` routes.
- Schema changes: edit `prisma/schema.prisma`, run `npm run prisma:migrate` (give it a descriptive name), commit the generated migration. New models get `churchId` with cascade delete. Update `prisma/seed.ts` with `upsert` if sample data helps.
- New env vars: update the matching `.env.example`, the app README, and `scripts/setup-local.js` if local setup should ask for it.

Web rules: App Router page at `src/app/<feature>/page.tsx` inside `AppShell`; shadcn components from `components/ui`; React Query + the axios instance in `src/lib/api.ts`; read lists as `res.data.data?.data ?? []`; load 20 per page and filter on the server; brand colours from the theme store, never hardcoded; `<Suspense>` wrapper if you use `useSearchParams()`. Hide controls the user's role can't use.

Mobile rules: screens in `src/screens/`, registered in `src/navigation/AppNavigator.tsx` in the right branch/tab/stack; API via `src/services/api.ts`; React Native Paper components; colours from `useChurchTheme` / `getColors(isDark)` / `useAppTheme` so dark mode and church branding work. Match the web feature's behaviour and role rules.

Commit in logical steps (e.g. `feat(api): ...`, `feat(web): ...`, `feat(mobile): ...`, or `fix(...)`).

## Phase 6: Verify

Run, for each app you touched, and fix until green:

| App | Commands |
|---|---|
| backend | `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` |
| web-frontend | `npm test`, `npm run typecheck`, `npm run lint` (run `npm run build` too if you added a page or changed routing) |
| mobile-app | `npm test`, `npm run typecheck` |

Rules:
- Run the **full** suite of each touched app, not only the new tests, to catch regressions.
- Never weaken, skip or delete an existing test to make it pass. Tests named `[#N] …` encode decisions the user already made: fix `src`, not the test. If an existing test fails because the agreed behaviour deliberately changes it, stop and ask the user before editing it.
- If you can't get something green after a few honest attempts, stop and report the exact failing output. Don't claim success.
- If a command can't run (e.g. dependencies not installed), say so and run `npm install` in that app only with the user's OK.

## Phase 7: Review the diff

1. `git diff origin/main...HEAD --stat` and read the full diff.
2. Check: every changed file belongs to this feature; no debug logs, commented-out code, secrets, `.env` files or local config; tenant isolation and role checks are in place; web and mobile behave the same.
3. Remove anything unrelated (revert it on this branch) and commit any fixes.

## Phase 8: Push and open the PR

1. `git status` must be clean. `git push -u origin <branch>`.
2. Open a PR into `main` with `gh pr create --base main --head <branch>`. Title: `feat: ...` or `fix: ...`. Body:
   - **Summary**: what and why, the classification (API / UI / Both).
   - **Decisions**: the answers the user gave in Phase 2.
   - **Changes**: per app.
   - **Database**: migration name and what it does, or "none". Note that Render runs `prisma migrate deploy` on merge.
   - **Tests**: new tests added and the results of each command from Phase 6.
   - **Manual test plan**: step-by-step checks on web and on mobile, with which seed user/role to log in as.
3. If `gh` is missing or not authenticated, give the user the compare URL `https://github.com/<owner>/<repo>/compare/main...<branch>?expand=1` (from `git remote get-url origin`) and the PR body to paste.

**Never merge the PR, never push to `main`, never force-push.** The merge is the user's step after they've tested it.

## Phase 9: Final report

Tell the user, briefly:
- Branch name and PR link.
- What was built, per app, and anything deliberately left out.
- Verification results (pass/fail per command; quote failures exactly).
- How to try it locally: `git switch <branch>`, then `npm run start:local` (and `cd backend && npx prisma migrate dev` if there's a migration).
- What happens on merge: backend (Render) and web (Vercel) auto-deploy from `main`; mobile needs `npx eas-cli update --branch preview --message "..."` for JS-only changes, or a new EAS build if native config/dependencies changed.
- Any unrelated issues you noticed but didn't touch.

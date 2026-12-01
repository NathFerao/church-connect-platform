# Church Connect: Mobile App

The Android and iOS app, built with Expo SDK 54, React Native 0.81, React Native Paper (Material Design 3) and React Navigation. It talks to the [backend API](../backend/README.md), and the screens match the website's.

Go back to the [main README](../README.md) for the overall setup order.

---

## 1. Prerequisites and install

| Need | For |
|---|---|
| Node.js 20 or 22 | Everything |
| A phone with the **Expo Go** app ([Android](https://play.google.com/store/apps/details?id=host.exp.exponent) / [iOS](https://apps.apple.com/app/expo-go/id982107779)) | The quickest way to try the app (no Google sign-in) |
| **Android Studio** with an emulator, *or* an Android phone with USB debugging | Running a full development build locally |
| **Xcode** (macOS only) | Running on an iOS simulator. On Windows, build iOS with EAS in the cloud instead |
| An **Expo account** (free, https://expo.dev/signup) | Cloud builds and over-the-air updates |

```bash
cd mobile-app
npm install
cp .env.example .env       # Windows PowerShell: Copy-Item .env.example .env
```

---

## 2. Configure the API address

> **Shortcut:** `npm run setup:local` at the repository root asks where you'll run the app (phone, Android emulator or iOS simulator), writes `EXPO_PUBLIC_DEV_API_URL` into `.env` for you, and starts Expo in Expo Go mode. See the [main README → One-command local setup](../README.md#3-one-command-local-setup-recommended).

The app reads the API address from these places:

| Where | Used for | What to set |
|---|---|---|
| `.env` → `EXPO_PUBLIC_DEV_API_URL` | **All normal API calls in development** (`__DEV__`) | The local backend as the device sees it (table below). If it isn't set, the app uses the fallback LAN IP in `src/services/api.ts` |
| `src/services/api.ts` → `API_BASE_URL` | **All normal API calls in release builds** | The production URL (your Render API). Release builds ignore `EXPO_PUBLIC_DEV_API_URL`, so a local `.env` never leaks into an EAS build or OTA update |
| `.env` → `EXPO_PUBLIC_API_URL` | The Google sign-in buttons | Optional. Leave it unset to use the production URL built into the screens (Google sign-in needs the hosted API; see section 5) |

All values include `/api/v1`, for example `https://<your-api>.onrender.com/api/v1`.

### Using a local backend from a phone or emulator

`localhost` on the phone means the phone itself, not your computer. Use:

| Running on | `EXPO_PUBLIC_DEV_API_URL` |
|---|---|
| Real phone on the **same Wi-Fi** as your computer | `http://<your-computer-LAN-IP>:5000/api/v1` |
| Android emulator | `http://10.0.2.2:5000/api/v1` (the emulator's alias for your computer) |
| iOS simulator | `http://localhost:5000/api/v1` |

Find your LAN IP:
- **Windows:** run `ipconfig` and look for "IPv4 Address" under your Wi-Fi adapter (for example `192.168.0.35`).
- **macOS:** `ipconfig getifaddr en0`.

On **Windows**, also allow the API through the firewall the first time Windows asks. If it didn't ask, add an inbound rule for TCP port 5000. Check it by opening `http://<LAN-IP>:5000/health` in the phone's browser.

> `.env` / `EXPO_PUBLIC_*` values are read when the JavaScript is bundled. After changing them, restart with `npx expo start -c`. The `-c` clears the cache.

---

## 3. Run the app

### Option A: Expo Go (quickest; no Google sign-in)

```bash
npx expo start
```
`expo-dev-client` is installed, so Expo starts in development-build mode. **Press `s`** to switch to Expo Go, then scan the QR code with your phone's camera (iOS) or the Expo Go app (Android). Email and password login and all screens work. **Google sign-in does not work in Expo Go.**

### Option B: Development build (full app, including Google sign-in)

This builds a real app with the `churchconnect://` link scheme installed.

**Locally:** needs Android Studio, or Xcode on a Mac:
```bash
npm run android     # expo run:android: builds, installs and starts on an emulator or connected phone
npm run ios         # expo run:ios: macOS only
```
The first build takes several minutes. After that, run `npx expo start` and the installed app connects to it.

**In the cloud with EAS:** no Android Studio needed:
```bash
npx eas-cli build --profile development --platform android
```
Install the APK from the link EAS gives you, then run `npx expo start` and open the app.

### Logging in
Use a seeded account. See [backend/README.md → seed](../backend/README.md#load-sample-data-seed). New sign-ups see the "not assigned to a church" screen until a church admin adds them.

---

## 4. Project structure

```
App.tsx                      # React Query + theme providers + navigator
src/
├── navigation/AppNavigator.tsx   # Picks: Auth screens / "Unassigned" / main tabs
├── navigation/linking.ts    # Deep links: reset-password?token=… → ResetPassword (skips the OAuth callback)
├── screens/                 # One file per screen (Login, Dashboard, Events, Prayers, ...)
├── services/api.ts          # axios instance: API address (API_BASE_URL, API_ORIGIN), adds login token, clears it on 401
├── stores/                  # Zustand: auth (SecureStore: auth_token, auth_user, auth_church), theme (dark mode in AsyncStorage)
├── providers/ThemeProvider.tsx   # React Native Paper theme from the church's colours
├── hooks/                   # useChurchTheme, useAppTheme, usePaginatedList (20 per page, infinite scroll), useDebouncedValue
├── components/              # Small shared UI (ListFooterSpinner)
├── utils/assetUrl.ts        # Turns API upload paths (/uploads/...) into full URLs for <Image>
└── theme/colors.ts          # getColors(isDark): light/dark colour palette
```

Navigation:
```
Not logged in      → Login, Register, ForgotPassword, ResetPassword
Logged in, no church → Unassigned
Logged in + church → Tabs: Dashboard · Announcements · Prayers · Testimonies · Events · More
                                                            More → Members, Settings
```

Screens get colours from `getColors(isDark)` or the church theme hooks. Don't hardcode colours. Create buttons for announcements and events only appear for `SUPER_ADMIN`, `CHURCH_ADMIN`, `PASTOR` and `LEADER`.

---

## 5. Google sign-in on mobile

1. The app opens `${EXPO_PUBLIC_API_URL}/auth/google?source=mobile&redirect_uri=churchconnect://auth/callback` in an in-app browser.
2. After Google, the API redirects to `churchconnect://auth/callback?token=...`, which reopens the app with the login token.

Requirements:
- A **development or release build**. It doesn't work in Expo Go.
- The **hosted API** (Render). Google won't redirect to a LAN IP, so a local backend can't be used from a phone.
- Google OAuth set up on the backend. See [backend/README.md → Google sign-in](../backend/README.md#5-google-sign-in-oauth). Nothing mobile-specific is registered with Google.
- The scheme `churchconnect` in `app.json` must stay the same. The backend only sends tokens to schemes in `MOBILE_REDIRECT_SCHEMES` (default `churchconnect`).

---

## 6. Building with EAS

[EAS](https://expo.dev/eas) builds the app in the cloud and delivers over-the-air updates.

### One-time setup

```bash
npx eas-cli login
```

**If you're using a different Expo account** from the one that created the project: `app.json` contains the original owner's `extra.eas.projectId` and `updates.url`. Delete both, then run:
```bash
npx eas-cli init               # creates a project under your account and writes the new projectId
npx eas-cli update:configure   # sets updates.url and adds update channels to eas.json
```

**Update channels:** for `eas update` to reach a build, the build profile in `eas.json` must have a channel, for example `"preview": { "channel": "preview", ... }`. `npx eas-cli update:configure` adds these. Rebuild after adding a channel, because existing APKs don't have it.

**Before publishing to the app stores**, change the placeholder `ios.bundleIdentifier` and `android.package` (`com.yourcompany.churchconnect`) in `app.json` to your own. These can't be changed after the first store release.

### Build profiles (`eas.json`)

| Profile | Produces | Use for |
|---|---|---|
| `development` | Development build (APK / simulator build) | Local development with `npx expo start` |
| `preview` | Installable **APK** | Sharing with testers: send them the download link |
| `production` | **AAB** for Google Play / IPA for the App Store; version number increments automatically | Store releases |

```bash
npx eas-cli build --profile preview --platform android      # tester APK
npx eas-cli build --profile production --platform android   # Play Store
npx eas-cli build --profile production --platform ios       # App Store (needs an Apple Developer account)
npx eas-cli submit --platform android                       # upload the latest build to the store
```

Release builds use the **production** URL in `src/services/api.ts`. Check it points to your Render API before building.

`.env` is git-ignored, so cloud builds **don't** see it. The Google buttons then use the Render URL hardcoded as the fallback in `LoginScreen.tsx` / `RegisterScreen.tsx`. If your API URL is different, set the variable for EAS with `npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://<your-api>.onrender.com/api/v1`, or update those fallbacks.

### Over-the-air updates (JavaScript changes without a rebuild)

```bash
npx eas-cli update --branch preview --message "Describe the change"
```
Installed apps on the matching channel download the update the next time they start. Close and reopen the app twice to see it. You **must rebuild** instead when you:
- add or upgrade a package with native code
- change `app.json` (icons, splash, scheme, permissions, version)
- upgrade the Expo SDK

`runtimeVersion` uses the `appVersion` policy, so an update only reaches builds with the same `version` in `app.json`.

### Password-reset links open the app (Android App Links)

The reset email links to `https://church-connect-platform.vercel.app/reset-password?token=…`. On Android, once this is set up, tapping that link opens the app's reset screen if the app is installed, and opens the website otherwise. Nobody is asked which one they want. Without the setup, everything still works: the link just opens the website.

What's already in the code:
- `app.json` → `android.intentFilters` tells Android the app handles `https://church-connect-platform.vercel.app/reset-password…` links (`autoVerify: true`).
- The app's navigation `linking` config (`src/navigation/linking.ts`) routes those links (and `churchconnect://reset-password?token=…`) to the Reset Password screen. It ignores them while someone is signed in (they stay on their current screen; sign out and tap the link again), and it never handles the Google sign-in callback `churchconnect://auth/callback`.
- The website serves `/.well-known/assetlinks.json`, the file Android checks to confirm the site trusts the app. It's built from two Vercel env vars, so there's no code to edit.

**One-time setup:**

1. **Get the app's signing fingerprint.** Run `npx eas-cli credentials`, then choose **Android** → a build profile (for example `preview`) → **Keystore**. Copy the **SHA256 Fingerprint** (it looks like `AB:CD:…`, 32 pairs). EAS normally uses one keystore for all profiles, so this one value covers your APKs.
   - If you later publish to Google Play with Play App Signing, also copy the **App signing key** SHA-256 from Play Console → *Test and release → App integrity*. Play re-signs the app with that key.
   - For a local `npx expo run:android` debug build, the fingerprint comes from `cd android && ./gradlew signingReport` (debug variant). Add it only if you want links to open debug builds.
2. **Set the env vars on Vercel** (Project → Settings → Environment Variables), then **redeploy**:

   | Variable | Value |
   |---|---|
   | `ANDROID_CERT_SHA256` | The fingerprint(s) from step 1, comma-separated |
   | `ANDROID_APP_PACKAGE` | `com.yourcompany.churchconnect` (the `android.package` in `app.json`; this is also the default) |

3. **Check the file.** Open `https://church-connect-platform.vercel.app/.well-known/assetlinks.json`. It should show your package name and fingerprint. `[]` means `ANDROID_CERT_SHA256` is missing or isn't a valid fingerprint.
4. **Check `FRONTEND_URL` on Render** is exactly `https://church-connect-platform.vercel.app`. The backend builds the email link from it, and the link's host must match the one in `app.json`.
5. **Rebuild the APK** (`npx eas-cli build --profile preview --platform android`) and install it. Intent filters are native config, so an OTA update isn't enough. Android verifies the link when the app is installed, so if you set up the env vars after installing, reinstall the app.
6. **Test it.** On the phone, run `adb shell pm get-app-links com.yourcompany.churchconnect`; the domain should say `verified`. Then send yourself a reset email from the app and tap the link.

**If you change the website's domain**, update the host in `app.json` (`android.intentFilters`) and in the `linking` prefixes in `src/navigation/linking.ts`, set the env vars on the new Vercel project, update `FRONTEND_URL`, and rebuild.

**If you change `android.package`**, set `ANDROID_APP_PACKAGE` to match, get the new fingerprint (a new package means new credentials) and rebuild.

**iPhone:** not set up. Universal Links need a paid Apple Developer account and an `apple-app-site-association` file. Until then, reset links on iPhone open the website, which works fine.

---

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| "Network Error" on login | The phone can't reach the API. Check `EXPO_PUBLIC_DEV_API_URL` in `.env` uses the LAN IP (restart with `npx expo start -c` after changing it), the phone is on the same Wi-Fi, the firewall allows port 5000, and `http://<LAN-IP>:5000/health` opens in the phone's browser |
| Works on the emulator, not on the phone (or the other way round) | They need different URLs. See the table in section 2 |
| Google sign-in opens, then nothing happens | You're in Expo Go (use a development build), or the app isn't using the hosted API |
| Changed `.env` but nothing changed | Restart with `npx expo start -c` |
| `eas update` published but the app doesn't change | The build has no channel, or a different `version` / runtime. See section 6 |
| Release APK can't connect | The production URL in `api.ts` is wrong, or the Render API is asleep (first request ~50 s) |
| Reset-password link opens the browser instead of the app | `assetlinks.json` is empty or has the wrong fingerprint, `FRONTEND_URL` doesn't match the host in `app.json`, or the app was installed before the file was right (reinstall). See "Password-reset links open the app" in section 6 |

---

## 8. Testing

Unit and screen tests use [jest-expo](https://docs.expo.dev/develop/unit-testing/) and React Native Testing Library. They run in Node: no device, emulator or backend needed.

```bash
npm test             # run every test once
npm run test:watch   # re-run tests as files change
npm run typecheck    # tsc --noEmit over the app and the tests
npx jest __tests__/screens/EventsScreen.test.tsx   # one file
```

Tests live in `__tests__/`, mirroring `src/` (`services/`, `stores/`, `hooks/`, `theme/`, `navigation/`, `screens/`). Shared helpers are in `__tests__/helpers/`. Global mocks are in `jest.setup.js` (SecureStore, AsyncStorage, expo-web-browser, expo-linking, safe area, icons, date picker).

The axios instance in `src/services/api.ts` is always mocked in screen tests, so no test hits the network. Add this to a new screen test:
```ts
jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
```
List responses use the real backend shape, `{ success, data: { data: [...], pagination } }` (`paginated()` in `helpers/fixtures.ts`).

What's covered:
- **API client**: dev vs production base URL (`__DEV__`), the `auth_token` Bearer header, a 401 deleting the token
- **Stores**: auth `setAuth` / `updateUser` / `logout` / `loadToken` with the SecureStore keys; dark mode persisted in AsyncStorage
- **Theme**: `getColors`, `useAppTheme`, `useChurchTheme` (church colours, defaults, dark vs light)
- **Navigation**: no token → Login; token without a church → Unassigned; token with a church → main tabs
- **Auth screens**: email login, Google sign-in URL and token exchange, register validation, forgot and reset password
- **Feature screens**: Dashboard counts; Announcements, Prayers, Testimonies and Events lists and create payloads; which roles see create buttons; event register and leave; members search and role filter; More menu; Settings profile, password, dark mode and sign out

Tests tagged `[#N]` in their names describe agreed behaviour that is still waiting for a fix, and they fail until that fix lands.

`it.todo` entries mark behaviour that looks wrong or unclear and still needs a decision. They show up as "todo" in the summary and don't fail the run.

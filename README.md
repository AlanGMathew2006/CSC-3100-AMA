# CSC-3100-AMA — PolyProvision

Campus dining planner: track nutrition and Dining Dollars, and
get meal recommendations. Requirements live in
[CONTEXT.md](./CONTEXT.md).

```
apps/
  web/                # React + Vite + TypeScript client
  mobile/             # Expo + React Native iOS client (phase 2: core screens)
packages/
  express-backend/    # Express + TypeScript API (Supabase Auth + Postgres)
    supabase/schema.sql   # tables, triggers, RLS policies
  shared/             # shared TypeScript types/utilities
```

## Run it locally

Short version (details in the sections below). You need Node 22,
a Supabase project and, for the phone, Expo Go from the App Store.

1. **Install**: `npm install` from the repository root, then build the
   shared package once: `npm run build --workspace=packages/shared`.
2. **Configure**: copy `packages/express-backend/.env.example` to
   `packages/express-backend/.env`, `apps/web/.env.example` to
   `apps/web/.env.local` and `apps/mobile/.env.example` to
   `apps/mobile/.env`; fill in your Supabase values.
3. **API and web**: `npm run dev` from the root starts the API on
   `http://localhost:8000` and the web app on `http://localhost:5173`.
4. **iPhone app**: in `apps/mobile/.env` set `EXPO_PUBLIC_API_URL` to
   this computer's LAN IP (for example `http://192.168.1.20:8000`; find
   it with `ipconfig getifaddr en0`) and `EXPO_PUBLIC_WEB_URL` to
   `https://polyprovision-web.vercel.app` (see "Email links on
   mobile"). With the API running, run
   `npx expo login` once if Expo asks you to, then `npx expo start`
   from `apps/mobile` and scan the QR code with the iPhone camera.
   The phone and the computer must be on the same Wi-Fi network.

## Run the checks

From the repository root:

```
npm run build && npm run lint && npm test
npm run typecheck --workspace=packages/express-backend
npm run typecheck:mobile && npm run lint:mobile && npm run test:mobile
npm run check:mobile-deps
```

In `apps/mobile` also run `npx expo-doctor` and
`npx expo export --platform ios`. `npm run test:system` runs the API
system tests. The same checks run on every pull request (GitHub
Actions). More in [TESTING.md](./TESTING.md).

## More documentation

- [Figma UI/UX Prototype](https://www.figma.com/design/DtDQLO2tD5tRSg4uKqdi5C/Campus-Provision---Wireframes-----Prototype?node-id=0-1&t=FDRAZVaRd2vh45Ab-1): Clickable UI prototype of the app screens. Last updated in October
- [SRD.md](./SRD.md): requirements, architecture, traceability and AI usage
- [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md): AWS cloud architecture (S3, CloudFront, ECS Fargate) and how it was set up
- [TESTING.md](./TESTING.md): test tools, levels and how to run them
- [data/DATA_TODO.md](./data/DATA_TODO.md): menu data that still needs a human
- [docs/notes/](./docs/notes/): sprint and iOS phase notes
- [CONTEXT.md](./CONTEXT.md): product rules and conventions
- [apps/mobile/README.md](./apps/mobile/README.md): React versions in the monorepo

## Getting started

```powershell
npm install
```

Copy the env templates and fill in your Supabase project values:

- `apps/web/.env.example` → `apps/web/.env.local`
- `packages/express-backend/.env.example` →
  `packages/express-backend/.env`

In Supabase **Authentication → URL Configuration**, add the web
app's password-reset URL to **Redirect URLs** (for local
development, `http://localhost:5173/reset-password`; add the
equivalent URL for each deployed web-app origin). The app sends
password-reset emails back to this route, where the user can
choose a new password.

For an existing Supabase project, apply these SQL migrations in
order in the SQL editor (or with the Supabase CLI):

1. `packages/express-backend/supabase/migrations/20261015000000_google_onboarding_profile.sql`
2. `packages/express-backend/supabase/migrations/20261015010000_defer_all_profiles_until_onboarding.sql`
3. `packages/express-backend/supabase/migrations/20261022000000_design_preferences.sql`

If the first migration was already applied, apply the second and
third. Then apply
`packages/express-backend/supabase/migrations/20261207000000_meal_log_refunds.sql`
(meal-log removal with Dining Dollar refunds) before deploying an
API that includes it: the API reads `meal_logs.deleted_at` and
calls `delete_meal_log`. Then apply
`packages/express-backend/supabase/migrations/20261208000000_budget_period.sql`
(the Dining Dollars term and dates on the profile, saved by
onboarding) before deploying an API that includes it. Then apply
`packages/express-backend/supabase/migrations/20261209000000_notifications.sql`
(in-app notifications and meal reminder settings) before deploying
an API or app that includes them: Profile saves the reminder
columns and Home calls `/api/notifications`. For a new project, run
`packages/express-backend/supabase/schema.sql`. New email and
Google users then receive their profile only when onboarding is
submitted. Start both the web app and API from the repository
root:

```powershell
npm run dev
```

The web app runs on `http://localhost:5173` and the API on
`http://localhost:8000`. To run only the API, use
`npm run dev --workspace=packages/express-backend`.

Other scripts: `npm run build`, `npm run lint`, `npm run test`.
For test setup and system-test coverage, see [TESTING.md](./TESTING.md).

Never commit `.env` files or the Supabase service-role key.

## Run the full app with Docker

Docker Compose starts the web app and API together. Supabase
remains an external service, so each teammate needs access to a
configured Supabase project and its database schema.

1. Install and start Docker Desktop.
2. Copy `.env.example` to `.env` and set `SUPABASE_URL` and
   `SUPABASE_PUBLISHABLE_KEY` to the values for your Supabase
   project.
3. Apply the database schema or migrations described above.
4. In Supabase **Authentication → URL Configuration**, add
   `http://localhost:8080/reset-password` to **Redirect URLs**.
   To let peers open the app from another machine, also allow
   the host machine's app URL, such as
   `http://192.168.1.20:8080/reset-password`.
5. From the repository root, run:

   ```powershell
   docker compose up --build
   ```

Open `http://localhost:8080` (or the port set by `WEB_PORT`).
Peers on the same network can use
`http://<host-machine-ip>:<port>` if the host firewall allows
inbound connections on that port. Stop the app with `Ctrl+C`;
run `docker compose down` to stop and remove its containers.

The web container serves the frontend and proxies API requests
to the API container, so the browser uses the same address for
both. This makes the app available on the local network; sharing
it over the public internet requires deploying it or using a
secure tunnel. Never commit `.env` files or a Supabase
service-role key.

## Mobile app (apps/mobile)

A native iOS client built with Expo and React Native. It talks to the
same Express API and Supabase project as the web app and reuses the
types, formatting and recommendation helpers in `packages/shared`.
It has the same screens as the web app, styled like it: Welcome, Log in
(with Forgot password), Sign up, onboarding, Home (dashboard and
recommendations), Explore (menu, filters, combos), meal and combo
details, Saved and Profile, plus Continue with Google. Email
confirmation and password reset links open in the browser (the web
app), not in the app.

1. Install **Expo Go** from the App Store on your iPhone.
2. Install dependencies from the repository root with `npm install`.
3. Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill in
   the values (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_WEB_URL` for the
   confirmation and password reset links). Use the same Supabase values as
   `apps/web/.env.local`.
4. Start the API from the repository root:
   `npm run dev --workspace=packages/express-backend`.
5. Build the shared package once (`npm run build --workspace=packages/shared`),
   then start Expo with `npx expo start` from `apps/mobile` (or
   `npm run mobile` from the root). Run `npx expo login` first if Expo
   asks you to sign in.
6. Scan the QR code with the iPhone camera and open it in Expo Go. The
   phone and the computer must be on the same Wi-Fi network.

On a phone, `localhost` is the phone itself, so `EXPO_PUBLIC_API_URL`
must be this computer's LAN IP address, for example
`http://192.168.1.20:8000` (find it with `ipconfig getifaddr en0` on
macOS). Alternatively, point `EXPO_PUBLIC_API_URL` at the deployed API,
`https://d3fb0orvkk0gia.cloudfront.net`. If the
phone can't reach the API, check that the firewall allows incoming
connections on port 8000. Restart Expo after changing `.env`.

The app is also hosted as a website at
https://d3fb0orvkk0gia.cloudfront.net; students can add it to their
home screen. `npm run export:web --workspace=apps/mobile` builds it into
`apps/mobile/dist`. The hosting is described in
[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

Checks: `npm run typecheck:mobile`, `npm run lint:mobile`,
`npm run test:mobile` and `npm run check:mobile-deps` from the
repository root (the root `npm test` and `npm run lint` only cover the
web app, the API and the shared package). `npx expo export --platform ios` in `apps/mobile` checks
that the app bundles.

### Meal reminder notifications on the phone

Meal reminders set in Profile come as phone notifications, scheduled
on the phone with `expo-notifications` (local notifications: no push
service, server job or account). They work in Expo Go. To try one:
in Profile, set a reminder a few minutes ahead on today's day and
save, allow notifications when the phone asks, then close the app.
Tapping the notification opens Explore. Without permission (or on
the web) reminders only show in the app's notification list. The
spending-pace warning is in-app only: sending it while the app is
closed would need push notifications from a server.

### Email links on mobile

Confirmation and password reset emails sent from the app link to the web
app at `EXPO_PUBLIC_WEB_URL`, so they work on any device the email is
opened on. Set it to `https://polyprovision-web.vercel.app` and add
`https://polyprovision-web.vercel.app/**` to Supabase Redirect URLs. A
LAN address doesn't work: Supabase rejects redirect URLs with an
IP-address host and falls back to the Site URL, which the phone can't
open. The email is still confirmed in that case; only the last page
fails. Pages that are only on your branch reach the Vercel site once
they are merged and deployed.

For release, universal links (iOS) and App Links (Android) can open the
app from the same `https://` link and fall back to the web page. They
need a development or release build (not Expo Go), plus
`apple-app-site-association` and `assetlinks.json` files on the web
site.

### Google sign-in on mobile

The app uses Supabase's browser-based OAuth with PKCE
(`apps/mobile/src/auth/googleSignIn.ts`): it opens Google in the
system sign-in sheet (`expo-web-browser`), checks that the sheet
came back to the app's callback URL, exchanges the one-time code for a
session and stores it on the device. No Google SDK, client ID or
secret is in the app; it uses the Google provider already set up in
Supabase for the web app.

It works in **Expo Go** and in a development or store build; only the
callback URL differs. Add the ones you use to Supabase
**Authentication → URL Configuration → Redirect URLs**:

| Where the app runs | Callback URL | Redirect URLs entry |
| --- | --- | --- |
| Development or store build (`scheme` in `app.json`) | `polyprovision://auth/callback` | `polyprovision://auth/callback` |
| Expo Go, started with `npx expo start --tunnel` | `exps://<id>.on.expo.app/--/auth/callback` (older Expo CLIs: `exp://<id>.exp.direct/...`) | `exps://**` and `exp://**` (development project only) |

In Expo Go, start Expo with `--tunnel`. Supabase Auth does not accept
redirect URLs whose host is an IP address, even when listed, so the
LAN form `exp://192.168.x.x:8081/--/auth/callback` falls back to the
Site URL (Safari then shows "couldn't connect" on `localhost`). The
tunnel gives a hostname instead; scan the tunnel QR code rather than
reopening the project from Expo Go's recent list, which keeps the LAN
address. In development the app logs the exact callback URL as
`[Google sign-in] redirect URL: …`. `exp://**` and `exps://**`
accept any Expo Go project, so keep them off the production project.
API calls are not redirects, so `EXPO_PUBLIC_API_URL` can stay the
LAN address. Nothing changes in Google
Cloud: Google still returns to Supabase's own
`https://<project-ref>.supabase.co/auth/v1/callback`.

New Google users go through onboarding like new email users (the
profile name comes from the Google account). Whether a Google sign-in
reaches an existing email/password account with the same address
depends on Supabase's identity linking for the project; check
**Authentication → Users** after the first Google sign-in rather than
assuming the accounts are one.

# Authentication Sequence Diagram 

1. New-Account Sequence Diagram
<img width="1182" height="1363" alt="Poly Provision UML Diagram-New_Account_Sequence_Diagram drawio (1)" src="https://github.com/user-attachments/assets/1f75f1ae-c009-4fef-8fbf-5ab50b83a060" />


2. Sign-In Sequence Diagram
<img width="1182" height="1073" alt="Poly Provision UML Diagram-Sign-In_Sequence_Diagram drawio" src="https://github.com/user-attachments/assets/0663fab6-bb7f-4ba0-9610-4a4228a479cb" />



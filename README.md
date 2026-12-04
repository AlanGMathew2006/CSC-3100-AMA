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
4. **iPhone app**: in `apps/mobile/.env` set `EXPO_PUBLIC_API_URL` and
   `EXPO_PUBLIC_WEB_URL` to this computer's LAN IP (for example
   `http://192.168.1.20:8000` and `http://192.168.1.20:5173`; find it
   with `ipconfig getifaddr en0`). With the API running, run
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

- [SRD.md](./SRD.md): requirements, architecture, traceability and AI usage
- [TESTING.md](./TESTING.md): test tools, levels and how to run them
- [data/DATA_TODO.md](./data/DATA_TODO.md): menu data that still needs a human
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
third. For a new project, run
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
details, Saved and Profile. Google sign-in and links that open the app
are not supported yet.

1. Install **Expo Go** from the App Store on your iPhone.
2. Install dependencies from the repository root with `npm install`.
3. Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill in
   the values (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_WEB_URL` for the
   password reset link). Use the same Supabase values as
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
macOS). This is needed until the backend is deployed (#23). If the
phone can't reach the API, check that the firewall allows incoming
connections on port 8000. Restart Expo after changing `.env`.

Checks: `npm run typecheck:mobile`, `npm run lint:mobile`,
`npm run test:mobile` and `npm run check:mobile-deps` from the
repository root (the root `npm test` and `npm run lint` only cover the
web app, the API and the shared package). `npx expo export --platform ios` in `apps/mobile` checks
that the app bundles. Email confirmation links and Google sign-in are
not supported on mobile yet (deep links are planned for phase 4).

# Authentication Sequence Diagram 

1. New-Account Sequence Diagram
<img width="1182" height="1363" alt="Poly Provision UML Diagram-New_Account_Sequence_Diagram drawio (1)" src="https://github.com/user-attachments/assets/1f75f1ae-c009-4fef-8fbf-5ab50b83a060" />


2. Sign-In Sequence Diagram
<img width="1182" height="1073" alt="Poly Provision UML Diagram-Sign-In_Sequence_Diagram drawio" src="https://github.com/user-attachments/assets/0663fab6-bb7f-4ba0-9610-4a4228a479cb" />



# Testing

## Selected tools and testing levels

- **Unit tests:** Node's built-in `node:test` runner with `tsx`
  runs the shared package and backend unit tests. Tests focus on
  small functions and services.
- **Component/UI tests:** Vitest with React Testing Library and
  jsdom tests web user interactions; Jest with React Native
  Testing Library tests mobile screens. These tests interact
  with accessible labels, buttons, and visible messages rather
  than component state.
- **Integration/system tests:** Node's `node:test` runner and
  `fetch` exercise backend HTTP routes together with service and
  data-access boundaries.
- **End-to-end tests:** Playwright runs browser journeys against
  the web app with stubbed API and authentication behavior.

The signup UI journey in
`apps/web/src/pages/auth/SignupPage.test.tsx` verifies that a
user sees a validation error for an invalid email domain, and
that a valid signup reaches the confirmation screen with the
normalized email address.

## Install and run

Install repository dependencies from the root:

```sh
npm install
```

Run the configured web, shared, and backend
unit/component/system suites:

```sh
npm test
```

Run mobile tests (this builds the shared package before Jest):

```sh
npm run test:mobile
```

Run backend system tests only:

```sh
npm run test:system
```

Run browser end-to-end tests. Install the Playwright Chromium
browser once from `apps/web` if it is not already installed:

```sh
cd apps/web
npx playwright install chromium
npm run test:e2e
```

Useful focused commands from the repository root:

```sh
npm run test --workspace=packages/shared
npm run test --workspace=packages/express-backend
npm run test --workspace=apps/web -- src/pages/auth/SignupPage.test.tsx
npm run test --workspace=apps/mobile -- src/lib/validation.test.ts
```

## System-test scope

The backend system tests in
`packages/express-backend/services/system.test.ts` cover:

- `GET /api/menu` through HTTP routing, the menu service, and
  data access.
- `POST /api/meal-logs` through HTTP routing, authentication
  injection, request validation, the user service, and data
  access.
- `DELETE /api/meal-logs/:logId`: the owner gets the refund,
  another student's log or a repeat is 404, and removed logs
  drop out of the dashboard totals, `spent_today` and meal
  targets.

The tests use Node's built-in `fetch` API and start a temporary
local HTTP server. Authentication and Supabase data access are
replaced with deterministic test doubles.

## External services and test data

The automated tests do not require a live Supabase project,
external API, environment variables, or test database:

- Backend unit and system tests inject fake database and
  authentication behavior.
- Web component tests mock Supabase and use local test data.
- Mobile component tests mock authentication.
- Playwright starts the local Vite server with stub Supabase/API
  environment values and intercepts application requests.

The normal app still requires the environment setup described in
`README.md`.

## Testing the meal-log refund SQL

`packages/express-backend/supabase/tests/meal_log_refunds.test.sql`
checks the charge and refund rules of
`migrations/20261207000000_meal_log_refunds.sql` inside the
database: exact refunds, a single refund for repeated deletes,
no charge or refund at locations that don't take Dining
Dollars, capped charges, balance edits, logs from before the
migration, ownership, and rollback of a failed insert. It runs
in one transaction that is rolled back, and stops at the first
failed `assert`. Run it only on a local or throwaway database,
never production.

With Docker, on a disposable Postgres (the stub adds the
Supabase roles, `auth.users` and `auth.uid()`):

```sh
cd packages/express-backend/supabase
docker run -d --rm --name pp-sqltest -e POSTGRES_PASSWORD=test postgres:17-alpine
# wait until `docker exec pp-sqltest pg_isready -U postgres` reports accepting connections
cat tests/plain-postgres-supabase-stub.sql schema.sql | docker exec -i pp-sqltest psql -v ON_ERROR_STOP=1 -U postgres
docker exec -i pp-sqltest psql -U postgres < tests/meal_log_refunds.test.sql
docker stop pp-sqltest
```

To test the upgrade path instead, load the stub and the
previous `schema.sql` (`git show main:packages/express-backend/supabase/schema.sql`),
then the migration, then the test. With the Supabase CLI's
local stack, skip the stub and run the test with
`psql "$(supabase status -o env | grep DB_URL | cut -d= -f2-)"`.
The script prints `meal_log_refunds: all checks passed`.

`tests/budget_period.test.sql` checks
`migrations/20261208000000_budget_period.sql` the same way
(run it after the other one, on the same database): onboarding
saves the term and dates, old 9-argument onboarding calls still
work, partial, reversed or out-of-range periods are refused, and
another student can't change them. It prints
`budget_period: all checks passed`.

`tests/notifications.test.sql` checks
`migrations/20261209000000_notifications.sql` the same way:
students read, add and update only their own notifications, can
change only the read, dismissed and resolved times and the text,
can't delete them; only one open notification per condition; a
meal reminder only once per slot and day; and the reminder
setting checks (days, `HH:MM` times, breakfast-lunch-dinner
order). It prints `notifications: all checks passed`.

## In-app notifications

Notifications are made by the API when the app asks for them
(`GET /api/notifications?tz=<IANA zone>`): when Home opens or
comes back into view, after a meal is logged or removed on Home,
and every 5 minutes while Home is open and visible. There is no
server scheduler, push, email or SMS. Making a notification never
changes the tracked balance.

**Phone reminders** (mobile only, `apps/mobile/src/lib/reminderNotifications.ts`):
meal reminders are also scheduled on the phone as local
notifications (`expo-notifications`), so they fire at the local time
even when the app is closed. `upcomingReminders` lists the next 7
days' reminders (today's only if their time hasn't come; logged
meals don't cancel them); the app replaces the schedule when it
starts or comes to the front and when Profile is saved, and clears it on sign-out or when notifications
aren't allowed. The phone asks for permission only when a reminder
is saved. Identifiers are one per slot per local date, so nothing is
scheduled twice. The pace warning stays in-app (it needs the
server). On the web, Profile says reminders only show while the app
is open.

**Spending-pace warning** (`budgetPace` in
`packages/shared/src/notifications.ts`), only with Budget alerts on:

- pace = Dining Dollars charged in the 7 full local days before
  today ÷ 7; funds = tracked balance + today's charges; days left
  = end date − today + 1.
- Warns when funds ÷ pace < days left (the balance would run out
  before the end date).
- No forecast, only a status in the notification sheet, when the
  balance or dates are missing or invalid, the balance is $0 or
  less, the period hasn't started or has ended, fewer than 7 days
  of it have passed, or those 7 days have fewer than 3 Dining
  Dollar charges.
- One open warning at a time (a unique index). Dismissing it hides
  it; while the condition lasts no new one is made. It is resolved
  when the condition stops (back on pace, or no forecast), and a
  new one is made only when the student falls behind again and at
  least 3 days after the last dismissal. An open warning's numbers
  are refreshed in place.

**Meal reminders** (`dueReminders`): optional Breakfast, Lunch and
Dinner times (local `HH:MM`, entered as AM/PM on the phone) on
chosen days. A reminder comes at its time whatever was logged
earlier that day, and stays due until the next chosen slot's time
(or midnight). Each reminder is made at most once per slot per
local date (a unique index), and resolved once a meal is logged at
or after its time, or its time has passed. Times use the
device's time zone through `Intl`, so daylight-saving changes
don't move them.

Tests: `packages/shared/src/notifications.test.ts` (rules, time
zones, DST), `packages/express-backend/services/notification-service.test.ts`
(planning, idempotent sync, dismissal and reappearance, ownership,
routes), `apps/web/src/components/NotificationCenter.test.tsx`,
`apps/web/src/pages/app/MealReminders.test.tsx` and the mobile
equivalents.

## Known limitations and future tests

Backend system tests use mocked data-access responses and do not
exercise live Supabase queries or RLS policies. Playwright
currently covers web browser journeys, not native mobile
devices, and external authentication providers are stubbed.
Future coverage could add isolated database/RLS tests and run
the mobile signup journey on a simulator or device.

## TDD example: malformed email domains

### Requirement

Shared signup and login validation must reject email addresses
with malformed dotted domains, such as `student@calpoly..edu`,
while preserving existing valid-email behavior.

### Red

A shared assertion was added to `validateSignup` for
`student@calpoly..edu`, plus a mobile login assertion for the
same address. Running `npm run test --workspace=packages/shared`
confirmed the shared test failed because validation previously
returned `null`.

### Green

The shared `isValidEmail` function was tightened so each
dot-separated domain label must be non-empty. This made the new
shared assertion pass and also applied the rule to mobile login
through the shared package.

### Refactor

The initial domain pattern was replaced with an explicit check
that:

- requires the basic email structure,
- splits the domain into labels, and
- requires at least two labels and no empty labels.

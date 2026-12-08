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

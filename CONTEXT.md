# PolyProvision — AI Coding Context

# Project purpose

PolyProvision is a mobile-first campus dining planner for Cal
Poly students who use Dining Dollars. It helps students choose
currently available dining-hall meals that fit their nutrition
goals, dietary needs, preferences, location, and remaining
Dining Dollar budget. The product should make this question easy
to answer: “What should I eat on campus right now that helps me
meet my goals without overspending?”

# Primary users

- First- and second-year Cal Poly students with Dining Dollar
  meal plans.
- Students who want to track calories and macronutrients,
  especially protein, carbohydrates, and fat.
- Students who need dietary/allergen filters or want convenient
  campus dining locations.

# Evidence and confirmed decisions

Evidence:

- Students need a better way of optimizing their Dining Dollar
  usage.
- Students want good food recommendations based on their
  nutritional needs.

Confirmed decisions:

- Students can view their current Dining Dollars amount.
- Students can edit filters for their specific nutritional
  needs.

# Constraints

- Do not include real student names, addresses, or other
  personal data in GenAI prompts.
- The system must support poor cellular connectivity for users.

# Open questions

- How should the number of meals per day for a student be
  calculated?
- Which nutritional filters should be part of the app?

# Current product scope

# Core MVP user journey:

1. Student creates an account or logs in.
2. First-time student enters Dining Dollar balance, a daily
   spending target, nutrition goals, dietary restrictions,
   preferred locations, and food preferences.
3. Student views current meal recommendations.
4. The system filters unavailable or incompatible meals, then
   ranks remaining meals by nutrition-goal fit, Dining Dollar
   value, and preferences.
5. Student views a meal’s price, macros, allergens, location,
   and availability.
6. Student saves or logs a meal.
7. The dashboard updates the remaining Dining Dollar balance and
   daily/weekly nutrition progress.
8. During onboarding or on Profile, the student can pick a Cal
   Poly term (dates prefilled from the Registrar calendar in
   packages/shared/src/budget-period.ts, editable) or custom
   dates. The app suggests a daily budget: (tracked balance +
   Dining Dollars charged today) / days left, today and the end
   date included. "Use" copies it into the daily target; it is
   never saved over the target on its own. Matching keeps the
   balance as a hard limit and uses the daily target to rank:
   meals over it still show, labeled "$X over today's budget".
9. A meal logged by mistake can be removed from Today's meals on
   the dashboard (after a confirmation). Its Dining Dollar charge
   is refunded once, unless the balance was typed in again after
   the charge.

# Important alternate states:

- No matching meals: explain why and allow the student to adjust
  filters or view closest matches.
- Meal exceeds daily budget: warn the student and offer
  lower-cost alternatives.
- Live menu data is unavailable: show the last synced data and a
  retry action.

# Current technology and folder conventions

- The current client is a React + TypeScript + Vite web app.
- The web app lives in apps/web.
- Run the web app from that folder with npm run dev.
- Do not run npx expo start for apps/web; Vite code is not an
  Expo project.
- The current app uses web React and CSS. It should remain
  responsive and mobile-first.
- Supabase is the planned backend for Auth, PostgreSQL data, and
  Row Level Security (RLS).
- Web tests: `npm test` runs Vitest with jsdom (page tests next to each page with the API layer mocked
  via `vi.mock("../../lib/api")`, mock data in src/test/fixtures.ts).
  `npm run test:e2e` (apps/web) is a Playwright smoke test that runs
  the dev server with a fake session and a stubbed API (e2e/stubs.ts);
  it is not part of `npm test`. First run: `npx playwright install
  chromium`.
- UI conventions: unknown values say "unavailable" (never 0 or
  "—"), calories and grams are whole numbers (formatAmount in
  packages/shared/src/format.ts), and a missing price says "Free with
  a meal", "Combo only" or "Price unavailable" (priceText in
  packages/shared/src/mealLog.ts). Both apps use these shared helpers.

# Native-mobile direction

The native iOS client is a separate Expo/React Native app at
apps/mobile. It has the same screens as the web app: Welcome, Log
in (with Forgot password), Sign up, onboarding, Home, recommended
meal, Explore (filters, combos), meal and combo details, Saved and
Profile, and Continue with Google (browser OAuth with PKCE, return
link polyprovision://auth/callback; README "Google sign-in on
mobile"). Email links still open the web app, not the mobile app.
Do not replace or silently convert the Vite web app. The two
clients share TypeScript types, API contracts, formatting, the
"unavailable" rules, Macro Match and Explore/Saved logic, form rules
and the password rules (packages/shared) and the same Supabase
backend, but React web UI components and CSS are rewritten with React
Native components and styles (colors, radii and spacing copied from
apps/web/src/App.css into apps/mobile/src/theme/tokens.ts). Pure logic
goes in packages/shared, not in either app.

- Auth: Supabase email/password and Google in both apps; the mobile
  session is stored on the device. Both apps use the same API client
  (packages/shared/src/api-client.ts, createApiClient): Bearer token,
  one refresh-and-retry on a 401, local sign-out on a second one.
  apps/web/src/lib/api.ts and apps/mobile/src/lib/api.ts only wire it
  to their Supabase session. The mobile app's Supabase client keeps the
  default (implicit) flow because the web reset page reads
  #type=recovery; only Google sign-in uses a short-lived PKCE client. "Forgot password?" sends the same reset email as the web; its
  link opens the web reset page (EXPO_PUBLIC_WEB_URL).
- The web app uses React 18, the mobile app React 19.3. Keep them
  apart: react, react-native and react-test-renderer are exact
  versions in apps/mobile/package.json, apps/mobile/metro.config.js
  pins them, and `npm run check:mobile-deps` fails on a second copy
  (see apps/mobile/README.md). Install mobile packages with
  `npx expo install` from apps/mobile and run `npx expo-doctor`.
- Mobile checks are separate from the web ones: `npm run
  typecheck:mobile`, `lint:mobile`, `test:mobile` at the root. The root
  `npm test` and `npm run lint` do not run them. Mobile screen tests
  mock the API layer (apps/mobile/src/lib/api).
- Config comes from apps/mobile/.env (EXPO_PUBLIC_API_URL,
  EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY,
  EXPO_PUBLIC_WEB_URL). On a phone the API and web URLs must be the
  computer's LAN IP, not localhost.

# Product and UI requirements

- Keep the app mobile-first, accessible, and easy to scan on a
  phone.
- Preserve the established PolyProvision visual identity unless
  explicitly asked to redesign it:
  - Centered PolyProvision text header.
  - Poly uses deep green; Provision uses Vegas Gold.
  - Bottom navigation has a green background, white inactive
    icons, and gold active icons.
- Main screens: welcome/onboarding, log in, sign up,
  goals/preferences, dashboard, recommendations, meal details,
  saved meals/history, and profile/settings.
- Dashboard should show daily and weekly progress for calories,
  protein, carbohydrates, and fat. Use clearly differentiated
  colors for macro progress.
- Every recommendation should provide a short explanation, such
  as “High protein and within today’s Dining Dollar target.”

# Recommendation rules

Recommendations must be explainable and deterministic for the
MVP. Do not add AI agents, LLM APIs, or paid third-party AI
services unless explicitly requested. When ranking a meal,
consider:

1. Availability and dining-hall hours.
2. Dietary restrictions, allergens, excluded foods, preferred
   locations, and cuisine preferences.
3. Remaining calorie and macro targets.
4. Remaining Dining Dollar balance and daily spending target.
5. A balance of nutrition fit and Dining Dollar value—not simply
   the cheapest meal.

# Recommendation algorithm

Implemented in packages/express-backend/services/recommendation-service.ts
(GET /api/recommendations). No AI: it is a small optimization model
(the classic "diet problem"), solved with the open-source HiGHS solver
(`highs` npm package, MIT, runs locally as WebAssembly).

1. Targets for the next meal: what is left of today's calorie and
   macro goals (goals minus today's meal logs, in Los Angeles time),
   divided by the meals left today (3 before 11:00, 2 before 16:00,
   then 1, unless the app passes meals_remaining).
2. Budget: the smaller of the Dining Dollar balance and what is left
   of today's spending target. No budget left means no
   recommendations, with the reason "over_daily_budget".
3. Candidates: locations that are open now (or whose hours are
   unknown), take Dining Dollars, and match the preferred or chosen
   location. Meals must have nutrition data, pass the dietary and
   allergen filters (isMealAllowed), be served right now (item serving
   windows, e.g. breakfast until 10:30; an unknown serving time is
   excluded), and have a price there, or be part of a combo.
4. Combos come in two kinds:
   - Build-your-own (Panda Bowl, Plate, Bigger Plate): the model picks
     exactly the combo's number of base and entree servings.
   - Fixed contents (Panda #1-#6 Plates, Chick-fil-A meals), from
     data/combo_contents.json: fixed parts (e.g. half Fried Rice, half
     Chow Mein, Orange Chicken, Broccoli Beef) plus "slots" where one
     choice is picked (a Chick-fil-A meal's side and drink). The slot
     choice is included in the combo price. A fixed combo is only used
     when its contents are verified (Taco Bell combos and Panda #4 are
     not yet), the combo is served now, and every fixed part passes
     the same filters as a standalone item. A slot choice that fails
     the filters is dropped; if a slot has no choice left, the combo
     can't be used.
5. For each location the model picks whole quantities, and every meal
   is built around a main dish (meal roles from data/meal_roles.json):
   1-2 mains, where any combo counts as one, and at most one combo of
   any kind; at most one side and one drink, and a Chick-fil-A meal's
   side and drink slots use those up; never desserts or sauces, and
   never items marked free_with_meal (sauces, fortune cookies; they
   show "Free with a meal" instead of a price). Up to
   2 of the same main, 1 of anything else, at most 4 items (a combo
   counts as one), and never over the budget.
   It minimizes how far the meal lands from each target (going under
   and going over are each weighted, relative to the target) plus a
   small cost term, so the answer is not simply the cheapest meal.
   That cost term is also why a meal deal wins over buying the same
   items separately. Nutrition priorities change the weights: "High
   protein" penalizes too little protein more, "Lower calorie"
   penalizes extra calories more, "Budget-friendly" raises the cost
   weight.
6. Locations are ranked by that objective (ties: lower cost, then
   name). Each result has the Macro Match score (0-100, see
   packages/shared/src/macro-match.ts), a per-macro breakdown, and a
   one-line explanation built from it. A combo's parts are listed as
   items "in combo", so the app can show each part and combine their
   allergens.

The same inputs always give the same output: meals, combos and slot
choices are sorted by id before the model is built.

# Data model expectations

Use these core concepts consistently:

- profiles: user identity, Dining Dollar balance, daily spending
  target, onboarding status.
- user_goals: calorie, protein, carbohydrate, and fat targets, set
  in onboarding and editable on the Profile tab (the old fiber_g
  column is no longer used).
- user_preferences: dietary restrictions, allergens,
  cuisine/location preferences, excluded foods, budget alerts,
  meal reminder days and local times.
- notifications: in-app spending-pace warnings and meal
  reminders (read/dismissed/resolved), made by the API when the
  app checks. On the phone, meal reminders are also local
  notifications scheduled with expo-notifications (they fire with
  the app closed); no server push, email or SMS, so the pace
  warning is in-app only. Rules in TESTING.md "In-app
  notifications".
- dining_locations: campus location names and hours.
- meals: canonical nutrition/allergen information.
- menu_offerings: live location-specific price, availability,
  and service date.
- meal_logs: historical logged meals with price/nutrition
  snapshots.
- saved_meals: bookmarked meals. Do not claim a specific Cal
  Poly dining API exists unless it has been verified. Until
  then, refer to the integration as Live Dining Menu & Nutrition
  Data Source/API.

# Security and backend rules

- Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code,
  committed files, or client-visible environment variables.
- Use public/publishable Supabase credentials only in the
  client, with RLS enabled.
- Users may access only their own profile, goals, preferences,
  meal logs, and saved meals.
- Menu data should be readable by authenticated users, but
  client applications must not be allowed to write menu data.
- Live menu imports/sync jobs belong in a protected server-side
  process.
- Use environment variables for all credentials. Update
  .env.example when adding a new required variable, but never
  put real credentials in examples.

# AI coding-agent operating rules

Before editing:

1. Inspect the relevant files, existing components, package
   scripts, and conventions.
2. State a short plan and identify assumptions.
3. Prefer the smallest change that satisfies the request.
4. Preserve existing user work, file structure, styles, and
   unrelated features.

While editing:

- Make focused, readable TypeScript changes.
- Reuse existing components and styles before creating new
  abstractions.
- Make functions loosely coupled and not hard coded
- Do not refactor the entire app, replace screens, rename broad
  folders, or install packages unless required for the requested
  task.
- Do not fabricate backend responses or mark an external
  integration as complete when it is only mocked.
- Keep mock data clearly labeled as mock/seed data.
- Do not run destructive database commands, delete files, reset
  git history, or apply remote migrations without explicit
  approval.

After editing:

1. Run the relevant available checks (npm run lint, npm run
   typecheck, npm run build, or the project equivalent) when
   safe.
2. Report files changed, what changed, tests run, and any
   remaining manual step.
3. Call out blocked items or missing credentials instead of
   guessing.

## General implementation rules of thumb

### Keep changes small and focused

- Implement one user-facing behavior at a time.
- Prefer a small, complete vertical slice over partially building
  many features.
- Do not refactor unrelated code while implementing a feature.
- If a change affects more than 3–5 files, explain why before
  editing.

### Keep files and components understandable

- One component should have one clear responsibility.
- Keep `App.tsx` focused on app-level routing/layout; move full
  screens into `pages/`.
- Split a component when it contains multiple screens, unrelated
  responsibilities, or becomes difficult to scan (often around
  200–300 lines).
- Extract a reusable UI element only when it is used in multiple
  places or is clearly complex enough to deserve its own file.

### TypeScript standards

- Use TypeScript for all new app code.
- Avoid `any`; define types/interfaces for user, meal, goal,
  preference, and recommendation data.
- Prefer explicit names: `remainingDiningDollars` is better than
  `balance` when context is unclear.
- Keep shared types in `src/types/`.

### Data and Supabase rules

- Keep Supabase queries out of presentational UI components when
  possible; place them in `services/` or hooks.
- Validate user input before sending it to Supabase.
- Handle loading, success, empty, and error states for every
  data-driven screen.
- Never trust client-side validation alone for security.
- Use RLS to enforce access to each student’s own data.

### UI and accessibility

- Build mobile-first and verify the layout at narrow phone widths.
- Use semantic HTML elements for the web app.
- Every button needs a clear label and visible loading/disabled
  state when submitting.
- Do not rely on color alone to communicate macro progress,
  warnings, or errors.
- Keep recommendation explanations concise and understandable.

### Business-logic rules

- Keep recommendation scoring deterministic and explainable for
  the MVP.
- Put nutrition, budget, and ranking calculations in dedicated
  utility/service files.
- Write calculations so inputs and outputs are easy to test.
- Do not add AI, paid APIs, or complex cloud infrastructure unless
  the task explicitly requires it.

### Before declaring work complete

- Test the main happy path manually.
- Test at least one error or empty state.
- Run the relevant lint, type-check, or build command.
- Report changed files, testing performed, and any remaining
  limitation or manual setup step.

# Preferred implementation sequence

1. Finish responsive web UI and prototype flows.
2. Add Supabase Auth, profiles, goals, and preferences.
3. Add locations, meals, and menu offerings with controlled seed
   data.
4. Implement meal logging, saved meals, and dashboard progress.
5. Implement deterministic recommendation ranking and
   explanations.
6. Add a verified live menu-data integration and protected sync
   job.
7. Add deployment/observability improvements after the MVP
   works.

# Definition of done for a feature

A feature is done only when it:

- Works through the intended user flow.
- Handles loading, empty, and error states where relevant.
- Fits the established PolyProvision UI and mobile layout.
- Protects user data appropriately.
- Has no known TypeScript/build errors.
- Does not silently break another screen or existing flow.

# Task prompt pattern for product-writing requests

When asked to draft product artifacts, use only the evidence and
confirmed decisions above:

1. Draft one user story for a named user.
2. Draft Given / When / Then acceptance criteria.
3. List assumptions separately.
4. List questions that require a manager or stakeholder
   decision.
5. Do not invent policy, timing, or privacy requirements.

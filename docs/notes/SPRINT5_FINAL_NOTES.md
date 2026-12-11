# Sprint 5 final notes

## 1. Five-minute demo script (web, then phone)

Do the demo during the day. Late at night only the Kennedy Library Subway is open, so most of Explore says "Not served right now" and Open now hides almost everything.

**Before you start**
- API, web app and `npx expo start` running (README, "Run it locally"). Phone and computer on the same Wi-Fi, `apps/mobile/.env` with the computer's LAN IP.
- Two accounts: one **new** account (no onboarding yet) and one **finished** account with a daily target, macro goals, "sesame" or "milk" as an allergen, and a few meals logged today. Have a second saved meal bookmarked.
- Both apps in light mode; switch to dark at the end.

**Web (about 2.5 minutes)**
1. Sign up with the new account (30 s): show the password rules, then "Check your email to confirm your account". Skip waiting for the email and log in with the finished account.
2. Home: Today's Nutrition ring (protein blue, carbs orange, fat purple), Nutrient Summary tiles, Dining Dollars card.
3. "What should I eat next?": point at Macro Match and the explanation, tap **Add to Today** and watch the ring and Dining Dollars change.
4. Explore: search "chicken", sort by Protein, switch **Open now**, tap the **+** on a Chick-fil-A item (toast), open a Subway sub and pick a location. Open a Panda Plate combo and build one (Add to Today is disabled until a base and two entrees are picked).
5. Allergens: open a Chick-fil-A item that contains the allergen from the profile (it is not recommended on Home). Open a Subway sub: it says "Allergen info unavailable" because the chart does not list its build. Say that unverified data is shown as unavailable, never guessed.
6. Saved: bookmark a meal, open Saved, unsave it.

**Phone (about 2 minutes)**
1. Same account on the iPhone: Home looks the same, same numbers.
2. Explore: the same search, filter chips, quick add and combo builder. Add a meal, go to Home and show the new total.
3. Meal details: allergens and the location picker. Saved tab: the meal bookmarked on the web is there.
4. Log in screen: tap **Forgot password?** (valid email) and show "Check your email to reset your password, then log in here."
5. Profile: switch to Dark and show the logo is readable.

## 2. Known limitations

- **Allergen data (#51)**: 120 of 192 items verified. Panda Express 0 of 20 (pandaexpress.com blocks scripts with a captcha, the official PDF must be downloaded by hand). Subway: 12 of 58 verified; the 46 subs and Fresh Fit items need their default build from the official menu page. Chick-fil-A Iced Coffee and Cold Brew and 4 Taco Bell items stay unverified. They show "Allergen info unavailable" and never match an allergen filter. See `data/DATA_TODO.md`.
- **Prices and serving times (#52)**: 97 rows in `data/manual_fill_in.csv` (36 prices, 3 serving windows, 58 combo-contents rows) need the Grubhub campus app. Until then those meals show "Price unavailable" / "Combo only" and unverified combos have no nutrition.
- **Deployment**: _Updated 2026-12-11:_ the mobile app (web build) and the API are deployed on AWS at https://d3fb0orvkk0gia.cloudfront.net (#22 S3/CloudFront, #23 ECS Fargate, #26 docs in [`docs/DEPLOYMENT.md`](../DEPLOYMENT.md)). CloudWatch alarms and a dashboard (#24) are not set up yet; container logs go to CloudWatch Logs. The original note said nothing was deployed (`DEPLOY_PREP` was off).
- **iOS phase 4 is not done**: Google sign-in, links that open the app (email confirmation, password reset), TestFlight. Forgot password opens the web page in the browser.
- The mobile screens were built from the web CSS and unit tests; there was no automated side-by-side screenshot comparison for phase 3.
- Build-your-own combo totals show "—" until the choices are complete (same as the web).
- Node 22.16 is used locally; jsdom prefers 22.22 or newer.
- `npm audit`: 22 moderate findings, no high or critical (checked 2026-11-28). Not fixed with `--force`.

## 3. Pull requests of this run and merge order (all into `main`)

| Order | PR | Branch | What it contains |
| --- | --- | --- | --- |
| 1 | #84 | `sprint5/fix-main` | Fixes the 2 failing sign-up tests and the backend test typecheck on `main` |
| 2 | #85 | `sprint5/app-routing-refactor` | Re-open of #76: AuthScreens/LoadingShell extraction and App routing tests (closes #42). Includes #84 |
| 3 | #86 | `sprint5/expo-setup` | Re-open of #80: iOS phase 2 (core screens, nutrition ring) plus the React pin (lock regenerated, Metro pin, `check:mobile-deps`, Expo 58.1). Includes #84 |
| 4 | #87 | `sprint5/dark-logo-contrast` | Web dark-mode logo contrast fix and test. Includes #84 |
| 5 | #88 | `sprint5/ios-phase3` | iOS phase 3: Explore, combos, meal detail, Saved, Forgot password, mobile logo fix. Built on #86, so merge #86 first |
| 6 | #89 | `sprint5/final-docs` | SRD, README, CONTEXT and these notes. Built on #88; the traceability names come from #86 and #88, so merge those first |
| 7 | see section 4 | `sprint5/allergen-data-followup` | Only if any allergen row could be verified |

**Update after joint testing:** #84, #85 and #87 are merged. Web bugs found on `main` are fixed in #93 (`sprint5/qa-fixes`), and #86, #88 and #89 include it. Merge the rest in this order: #93, #86, #88, #89.

Because #84 is included in the others, whichever is merged first brings it in; the later ones then show no change for those files. If a PR shows a README or `package-lock.json` conflict after another one merges, merge `main` into the branch.

## 4. Allergen follow-up (Part 6)

One more attempt on 2026-11-28 with headless Chromium (no login, no captcha solving). Nothing could be verified, so there is no PR and the data files are unchanged.

- **Subway** (46 subs): subway.com menu pages (`/en-us/menunutrition/menu/all` and a sub page) fail with `ERR_HTTP2_PROTOCOL_ERROR` on two tries each, so no default build could be read.
- **Panda Express** (20): `pandaexpress.com/nutritioninformation` answers HTTP 403 again. Stopped there, as planned.
- **Taco Bell** (4): the tacobell.com product pages (Chips & Guacamole, Creamy Jalapeño Sauce, Side of Nacho Cheese) fail with the same HTTP/2 error.
- **Chick-fil-A Iced Coffee**: the official page now shows the Iced Coffee as 240 cal / 8 g protein / 4.5 g fat made with 2% milk. Our campus row is 200 cal / 7 g / 4 g, so it is not the same product and was left unverified. Cold Brew was not found on a page that matches 130 cal.

Still a job for a person in a normal browser: Subway default builds, the Panda allergen PDF and the Taco Bell sides.

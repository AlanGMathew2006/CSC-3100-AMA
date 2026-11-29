# iOS app phase 3 notes (issue #73)

Branch `sprint5/ios-phase3`. Explore, meal and combo details, Saved and Forgot password now work in the iPhone app. The "coming in the next phase" placeholders are gone.

## Screens

| Screen | Web source | Notes |
| --- | --- | --- |
| Explore | `MenuPage`, `MealCard` | Search, the Location/Price/Protein/Calories/Dietary chips with their choice list, "Open now" and its hours note, meal cards with Macro Match, the open badge and serving window, "Dining Locations" and "Combos & Meals". The small "+" adds the meal at once when it is sold at one location (toast "Added to today", or the "Price unavailable" note for unpriced items) and opens the details when it is sold at several. Failed adds toast "Couldn't add to today: ...". "Combo only", "Free with a meal" and "Price unavailable" come from the shared price text. |
| Meal details | `MealDetailPage` | Photo (chicken rice bowl) or a colored block, venue chip, bookmark, price, four nutrition tiles ("unavailable" for unknown), "Why this fits your goals", Macro Match, allergens ("Allergen info unavailable" when not verified), serving window, "Where are you eating it?" (defaults to a location serving it now, shows prices and "not served now"), Save meal, Add to Today ("Adding…", the error under the buttons, toast on success), lower-cost alternative. |
| Combo details | `ComboDetailPage` | Build-your-own Bowl/Plate/Bigger Plate (base, optional half-and-half, entrees; Add to Today stays disabled until the base and every entree are chosen; totals follow the choices), verified fixed combos (side/drink choices, source line) and unverified ones ("Contents unverified", can still be logged without nutrition). |
| Saved | `SavedMealsPage` | Saved meals (also items that left the menu), unsave with "Meal removed from saved plans", Provision Insights, Recent Choices (last 14 days), Retry links on errors. |
| Bookmarks | `MealCard` | On Explore, Saved and Home cards (Home: only for single-item recommendations, like the web). A single-item recommendation on Home now opens that meal's details; several items open the recommended meal, whose item cards open each item's details. |
| Forgot password | `LoginPage` | Sends the same Supabase reset email as the web (`redirectTo` is the web app's `/reset-password`, built with the shared `getPasswordResetRedirect` from `EXPO_PUBLIC_WEB_URL`). Then shows "Check your email to reset your password, then log in here." The link opens the web reset page in the phone's browser; no deep links. |
| Logo | `BrandHeader` | Dark-mode "Poly" now uses the dark text color (same fix as the web PR for the dark logo). |

## Moved to `packages/shared`

`explore.ts`: search/filter/sort (`exploreItems`), filter choices, locations and open status, the hours note, visible combos, empty and toast texts, lower-cost alternative, saved items, recent choice labels, build-your-own and fixed combo picks. `recovery.ts`: the reset link. The web pages use them too (their tests still pass), and both have `node:test` tests.

## Decisions and differences from the web

- Dropdowns: the web uses `<select>`. The app uses a small sheet (`SelectField`) with the same choices and labels, because adding a native picker package would need another dependency in the monorepo.
- Forgot password text is "Check your email to reset your password, then log in here." (as asked for the app); the web says "Check your email for a password reset link."
- Meal photo placeholder is a flat sand-colored block, not the web's gradient.
- Build-your-own totals show "—" until the choices are complete, as on the web (a state, not a missing value). Unknown nutrition still says "unavailable".
- Explore needs the web URL only for Forgot password; new `.env` key `EXPO_PUBLIC_WEB_URL` (see `.env.example`).
- Screens reload when you come back to a tab, like the web pages do when they open.
- Not done: Google sign-in and opening links in the app (deep links), TestFlight (phase 4). I did not set up Expo web + Playwright for side-by-side screenshots in this run, so there is no pixel comparison for the new screens; they follow the web CSS values.

## How to test on your phone

Setup as in the README ("Mobile app"): `apps/mobile/.env` with the API URL, Supabase values and now `EXPO_PUBLIC_WEB_URL=http://<your LAN IP>:5173`; API running; `npx expo start` in `apps/mobile` (restart after changing `.env`); scan the QR code with Expo Go. Do it during the day (late at night only the Kennedy Library Subway is open).

1. Log in. Tap **Forgot password?** with an empty email: you should see "Enter your email above, then choose Forgot password." Type your email, tap it again: "Check your email to reset your password, then log in here." Open the email on the phone: the link opens the web reset page.
2. **Explore**: type "turkey" in the search, then clear it. Tap each chip (Price, Protein, Calories, Dietary, Location) and pick a choice; tap **Open now** (a note appears if some hours are unknown). Scroll to "Dining Locations" and "Combos & Meals".
3. Tap the **+** on a meal sold at one place (for example a Chick-fil-A item): toast "Added to today". Tap **+** on a meal sold at several places (a Subway sub): the details open.
4. Tap a bookmark on a card: toast "Meal saved to your plans". Tap it again: "Meal removed from saved plans".
5. Open a meal. Check nutrition, allergens (an item without verified allergens says "Allergen info unavailable"), the serving window, and the location picker. Pick another location, tap **Add to Today**, then check the Home tab totals. Turn off Wi-Fi and tap it again to see the error text under the buttons.
6. Open a Panda **Plate** combo: Add to Today stays grayed until you choose a base and two entrees; try half and half. Open a Chick-fil-A meal combo (change the side), and an unverified combo (Taco Bell).
7. **Saved**: your bookmarked meals appear; tap one to open it; remove one with its bookmark (toast). Recent Choices shows what you added.
8. **Home**: a single-item recommendation opens its meal; a multi-item one opens "Recommended Meal", whose item cards open details.
9. **Profile**: switch to Dark and check the "Poly" part of the logo is readable.

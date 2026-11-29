# apps/mobile: PolyProvision for iPhone

Expo + React Native app. Setup, `.env` and running on a phone are in the
repository README ("Mobile app"). This file covers the one thing that is easy
to break in the monorepo.

## Pinning React

The web app uses React 18, this app uses React 19.3 and React Native 0.88. If
npm puts a package that needs React (for example `@react-navigation/core`) next
to the web app's React 18, the app crashes with "Invalid hook call" and
`npx expo-doctor` reports duplicate React.

What keeps it safe:

- `react`, `react-native` and `react-test-renderer` are exact versions in
  `package.json` (a newer `react-test-renderer` needs a newer `react` than the
  pinned one and makes `npm install` fail).
- `metro.config.js` makes Metro load `react` and `react-native` from this app,
  no matter which package asks for them.
- `npm run check:mobile-deps` (root) or `npm run check:deps` (here) walks every
  package this app depends on and fails if one of them would load a different
  `react` or `react-native` than this app, or if the web app and this app end
  up sharing one React copy. CI runs it in the mobile job.

If the check fails after you add or upgrade a package: run
`npm ls react`, make the new package use the pinned versions (or pin its
peer), delete `node_modules` and run `npm install`, then `npm run check:mobile-deps`
and `npx expo-doctor` until both pass. Never edit `package-lock.json` by hand.

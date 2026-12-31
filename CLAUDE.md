# TutorWeek

PWA for a private tutor: schedule, payments, student balances, finances. React + TypeScript + Vite + Tailwind, Firebase (Auth, Firestore, Hosting).

## Commands

- `npm run dev:local` — dev server in local mode (data only in the browser). Use this for development.
- `npm run dev` — dev server with the Firebase from `.env.local`: this is **real data**.
- `npm run test:emulator` — access rules, sealing of old records and deleting an account on the Firestore and Auth emulators (needs Java). Run it after changing `firestore.rules` or `src/data/firebase.ts`.
- `npm run lint && npm test && npm run build` — must all pass, with no lint warnings, before a commit.

## Layout

- `src/domain/` — pure logic without React (occurrences, FIFO payment allocation, finances). Cover changes with tests.
- `src/data/` — stores: Firestore or localStorage, behind the `Store` interface; backups.
- `src/screens/`, `src/ui/` — screens and shared components.
- `src/i18n/` — translations and the current language.
- `vite.site.ts` — puts `VITE_SITE_URL` into `index.html`, generates `robots.txt` and `sitemap.xml`, limits iframes to the Firebase auth domain.
- `firebase.json` — hosting and security headers. The Content-Security-Policy allows no inline scripts; a new external host must be added there.

## Rules

- Billing and data model rules are in `SPEC.md`. Read it before changing them, and update it with the change.
- UI texts exist in Ukrainian and English: add them to both `src/i18n/uk.ts` and `src/i18n/en.ts`, never inline. Read `t` while rendering, not into module constants.
- A component file exports only components; hooks and helpers live in their own files.
- Stored data must keep loading: don't rename or drop fields, storage keys or the backup format without a migration.
- Firebase is loaded lazily: import `src/data/firebase.ts` only from `CloudApp`; read the config from `src/data/config.ts`.
- No project IDs, site names or keys in the repository: they belong in `.env.local` and `.firebaserc`. The one exception is the public app address in the READMEs.

## Git and publishing

- Commit messages are short and simple, in English, without `Co-Authored-By`.
- Pull requests you create are in English: title and description. No "Generated with Claude Code" line.
  - Title: short, imperative.
  - `## What changed`: user-visible changes, a few bullets.
  - `## How it was checked`: what ran and what was tried by hand; say what was not checked.
  - `## Before / after merging`: manual steps (deploy, Firestore rules, settings), or "none".
- Never push or deploy unless asked.
- Deploy is manual: GitHub → Actions → Deploy. `firestore.rules` are deployed separately (`npx firebase deploy --only firestore:rules`).

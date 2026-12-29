![TutorWeek — schedule and payments for private tutors](public/og-image.jpg)

# TutorWeek

**English** · [Українська](README.uk.md)

A free app for private tutors: schedule, student payments and earnings in one place.
It installs on a phone straight from the browser, without the App Store, and works offline.
The app's interface is in Ukrainian.

**[Open the app](https://tutorweek.web.app)** · [How to install](https://tutorweek.web.app/install) · [Specification](SPEC.md)

| Schedule | Students | Finances |
|:---:|:---:|:---:|
| <img src="docs/screenshots/schedule.jpg" width="250" alt="Schedule: next lesson, birthdays, week"> | <img src="docs/screenshots/students.jpg" width="250" alt="Student list with subjects and payment status"> | <img src="docs/screenshots/finance.jpg" width="250" alt="Finances: money received and earnings for the month"> |

<sub>The screenshots show made-up demo data.</sub>

## Features

- **Schedule** built automatically from each student's lesson days; reschedule or cancel in one tap.
- **Payments** per lesson or in packages, with every student's debts and prepayments.
- **Finances**: money received and earnings by week, month and year.
- **Holidays and breaks**, birthdays, notes and parents' contacts.
- **Calendar**: sync with Google Calendar or export an `.ics` file.
- **Backups**, light and dark themes, sync through Google sign-in.

## Tech stack

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-DD2C00?style=for-the-badge&logo=firebase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)

Firebase services used: Auth, Firestore and Hosting.

## Running locally

```bash
npm install
npm run dev:local   # local mode: data stays in this browser
```

`npm run dev` reads the settings from `.env.local` and works with the **real database**. Without `.env.local`, both commands run in local mode.

```bash
npm run lint    # no warnings allowed
npm test        # tests for payment and finance logic
npm run build   # build into dist/
```

## Making changes

1. Create a branch from a fresh `main`: `git switch main && git pull && git switch -c feature/name`.
2. Develop with `npm run dev:local`; add tests for changes in `src/domain/`.
3. `npm run lint && npm test && npm run build`.
4. Push the branch and open a pull request into `main`.
5. Merge when **Checks** pass.
6. Publish separately: Actions → Deploy → Run workflow.

We don't push to `main` directly. GitHub doesn't block it, so this is a convention.

Commit messages are short and in English. Project rules for people and AI assistants are in [CLAUDE.md](CLAUDE.md). Once a month Dependabot proposes dependency updates as separate pull requests.

## Your own copy

To publish your own copy of the app:

1. Create a project in the [Firebase console](https://console.firebase.google.com) and add a web app to it.
2. Enable Authentication → Sign-in method → **Google** and create a Firestore database.
3. Copy the example settings and fill in your values:

   ```bash
   cp .env.example .env.local
   cp .firebaserc.example .firebaserc
   ```

4. Sign in to Firebase and publish the app together with the access rules:

   ```bash
   npx firebase login
   npm run build && npx firebase deploy
   ```

Neither file with your values goes into git. The Firebase CLI is installed in the project, so run it through `npx`.

- For Google Calendar sync, enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) and add the `https://www.googleapis.com/auth/calendar.app.created` scope in Google Auth Platform → Data Access.
- The site ID is the same as the project ID by default.
- If `VITE_FIREBASE_AUTH_DOMAIN` is not the standard `*.firebaseapp.com`, add the domain in Authentication → Authorized domains, and `https://<domain>/__/auth/handler` to the OAuth client's authorized redirect URIs.
- The access rules are in `firestore.rules`: each user sees only `users/{their uid}/…`.

## GitHub Actions

- **Checks** — lint, tests and build on every pull request and push to `main`.
- **Deploy** — publishes to Firebase Hosting. It runs only by hand: Actions → Deploy → Run workflow. It does not publish the Firestore rules.

Deploying needs these in Settings → Secrets and variables → Actions:

- variables: all values from `.env.local`, plus `FIREBASE_SITE_ID`;
- the `FIREBASE_SERVICE_ACCOUNT` secret: the JSON key of a service account with the **Firebase Hosting Admin** role.

## Installing on iPhone

In Safari, open the app's address → **Share → Add to Home Screen**.
The app then opens like any other, works offline and syncs as soon as you're connected.

## Installing on Android

In Chrome, open the app's address → **⋮** menu → **Install app** (or **Add to Home screen** → **Install**).
In Samsung Internet: **≡** menu → **Add page to** → **Home screen**.
The app then appears on the home screen and among your apps.

## Structure

- `src/domain/` — pure logic without React: generating lessons from the schedule, allocating payments (FIFO), finances. Covered by tests.
- `src/data/` — storage: Firestore (with offline cache) or localStorage.
- `src/screens/` — screens: day schedule, students, student card, finances.
- `firestore.rules` — each user sees only `users/{their uid}/…`.

## License

[MIT](LICENSE): you may use, change and share the code, including commercially, as long as you keep the copyright notice and license text.

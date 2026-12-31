<div align="center">

<img src="public/favicon.svg" width="84" alt="TutorWeek logo">

# TutorWeek

**The weekly planner for private tutors that knows who has paid.**

Lesson schedule, student payments and earnings in one app.<br>
Installs on a phone straight from the browser and works offline. The interface is in Ukrainian and English.

[**Open the app →**](https://tutorweek.web.app) &nbsp;·&nbsp; [Install](#install-on-your-phone) &nbsp;·&nbsp; [Self-host](docs/self-hosting.md) &nbsp;·&nbsp; [Develop](#development) &nbsp;·&nbsp; [Українською](README.uk.md)

[![Checks](https://github.com/EugeneZOM/tutorweek/actions/workflows/ci.yml/badge.svg)](https://github.com/EugeneZOM/tutorweek/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)
![React](https://img.shields.io/badge/React-19-087ea4)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6)
![Firebase](https://img.shields.io/badge/Firebase-dd2c00)

<img src="docs/media/hero.webp" alt="TutorWeek on a phone: the day schedule, a student with unpaid lessons, the student list and monthly finances, in light and dark themes" width="100%">

<sub>All names and amounts in the screenshots are made-up demo data.</sub>

</div>

## Why TutorWeek

- **The schedule fills itself.** Set each student's lesson days once, and every week is ready. One-off changes don't break the rest.
- **No more counting in your head.** Every payment covers the oldest unpaid lessons first, so you always see who owes you and who has paid ahead.
- **You know what you earn.** Money received and lessons given are counted separately, by week, month and year.
- **Free, with no ads or analytics.** The code is open under the MIT license, so you can also run your own copy.

## See it in action

<table>
<tr>
<td width="33%" valign="top">

### Record a payment

The amount owed is already filled in. Save it, and the lessons are marked as paid.

<img src="docs/media/payment.webp" alt="Recording a payment that clears a student's debt" width="260">

</td>
<td width="33%" valign="top">

### Move a lesson

Tap a lesson, shift the time, done. The regular schedule stays as it was.

<img src="docs/media/reschedule.webp" alt="Moving a lesson 30 minutes later" width="260">

</td>
<td width="33%" valign="top">

### Check your earnings

Switch between week, month and year to see what came in and what is still planned.

<img src="docs/media/finances.webp" alt="Switching finances between week, month and year" width="260">

</td>
</tr>
</table>

## Screenshots

| Lesson details | Lesson packages | Parents and contacts | Notes |
| :---: | :---: | :---: | :---: |
| <img src="docs/media/screen-lesson.webp" width="200" alt="Lesson sheet with status and rescheduling"> | <img src="docs/media/screen-package.webp" width="200" alt="Recording a package of eight lessons"> | <img src="docs/media/screen-contacts.webp" width="200" alt="Student card with parents' contacts and call buttons"> | <img src="docs/media/screen-notes.webp" width="200" alt="All notes in one list with search"> |
| **Day plan** | **Who owes you** | **Settings** | **New student** |
| <img src="docs/media/screen-day-dark.webp" width="200" alt="Lessons of one day in the dark theme"> | <img src="docs/media/screen-owed-dark.webp" width="200" alt="Unpaid amounts and earnings by subject in the dark theme"> | <img src="docs/media/screen-settings-dark.webp" width="200" alt="Subjects and vacation in the dark theme"> | <img src="docs/media/screen-new-student-dark.webp" width="200" alt="New student form in the dark theme"> |

## Features

| Area | What you get |
|---|---|
| 📅 **Schedule** | Weekly lessons, one-off lessons, rescheduling, cancellations and no-shows |
| 💳 **Payments** | Per lesson or in packages, debts and prepayments for each student |
| 📈 **Finances** | Money received and earnings by week, month and year |
| 🏖️ **Breaks** | Your vacation and each student's holidays or time away |
| 👨‍👩‍👧 **Students** | Subjects, notes, parents' contacts and birthday reminders |
| 🔄 **Calendar** | Google Calendar sync or an `.ics` file |
| 💾 **Your files** | Full backup and restore, tables for Excel or Google Sheets |
| 🌗 **Comfort** | Ukrainian and English, light and dark themes, offline work, sync between devices |

## Install on your phone

Open **[tutorweek.web.app](https://tutorweek.web.app)** and sign in with your Google account. To look around first, load the example data on the start screen; you can remove it in one tap.

| iPhone (Safari) | Android (Chrome) | Android (Samsung Internet) |
|---|---|---|
| **Share** → **Add to Home Screen** | **⋮** → **Install app** | **≡** → **Add page to** → **Home screen** |

Step-by-step guide: [tutorweek.web.app/install](https://tutorweek.web.app/install).

## Your data

- **Where it is.** In the hosted app, records are stored in Google Cloud Firestore, with a copy on your device for offline work.
- **Who can read it.** Records are encrypted on your device, and the key is kept in the app's hidden folder on your Google Drive, on your devices and in a spare key you can save from the settings. The [access rules](firestore.rules) let each user read and write only their own records. The owner of the Firebase project sees your account's email, name and photo and how many records there are and when they change, but not what is in them. Google stores both the encrypted records and, on your Drive, the key. You also trust the published app code; if that matters to you, [run your own copy](docs/self-hosting.md).
- **Don't lose the key.** If the key is gone from Google Drive and all your devices and you have no spare key, nobody can recover the data. Backups and exported tables are not encrypted, so keep them safe.
- **Google Calendar** is optional. The app asks for access only to the calendar it creates.
- **Take it with you.** Save a full backup or export tables from the settings at any time.
- **Delete it.** Settings → Account → Delete account and all data removes the records, the key on Google Drive and the account. Files you saved and the TutorWeek calendar in Google Calendar stay with you.

More in the [privacy policy](https://tutorweek.web.app/privacy).

## Self-hosting

You need a free Firebase project with Google sign-in and Firestore. Follow the [self-hosting guide](docs/self-hosting.md) to set it up and deploy.

## Development

You need Node.js 22.12 or newer (CI uses 24).

```bash
npm install
npm run dev:local
```

This starts the app in local mode: no Firebase and no sign-in, data stays in your browser.

| Command | What it does |
|---|---|
| `npm run dev:local` | Dev server in local mode |
| `npm run dev` | Dev server with the Firebase from `.env.local`, which is **real data** |
| `npm run lint` | Lint, no warnings allowed |
| `npm test` | Tests |
| `npm run build` | Type check and build into `dist/` |

Built with React, TypeScript, Vite, Tailwind CSS and Firebase (Auth, Firestore, Hosting).

| Path | Contents |
|---|---|
| `src/domain/` | Pure logic without React: lessons, payment allocation (FIFO), finances |
| `src/data/` | Storage (Firestore or localStorage) and backups |
| `src/screens/`, `src/ui/` | Screens and shared components |
| `src/i18n/` | Ukrainian and English texts |
| [`SPEC.md`](SPEC.md) | Data model and billing rules (in Ukrainian) |

To propose a change, read [CONTRIBUTING.md](CONTRIBUTING.md).

## Feedback

Found a bug or missing something? [Open an issue](https://github.com/EugeneZOM/tutorweek/issues), in Ukrainian or English. For security problems, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE): you may use, change and share the code, including commercially, as long as you keep the copyright notice and license text.

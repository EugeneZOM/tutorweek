# Self-hosting

To publish your own copy of the app, run these from the project folder after `npm install`.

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

- For the encryption key, enable the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) and add the `https://www.googleapis.com/auth/drive.appdata` scope in Google Auth Platform → Data Access. Without it the app works with a spare key only. `Google Drive: 403 SERVICE_DISABLED` or `accessNotConfigured` in the browser console means the API is off.
- For Google Calendar sync, enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) and add the `https://www.googleapis.com/auth/calendar.app.created` scope in Google Auth Platform → Data Access.
- The site ID is the same as the project ID by default.
- If `VITE_FIREBASE_AUTH_DOMAIN` is not the standard `*.firebaseapp.com`, add the domain in Authentication → Authorized domains, and `https://<domain>/__/auth/handler` to the OAuth client's authorized redirect URIs.
- The privacy policy at `/privacy` is a draft written for the hosted app. Before giving your copy to others, change the `privacy` texts in `src/i18n` and the contact link in `src/screens/PrivacyPage.tsx` to say who runs it and how to reach you.
- The access rules are in `firestore.rules`: each user sees only `users/{their uid}/…`.

## Security headers

`firebase.json` sends a Content-Security-Policy and other security headers with every page. There is nothing to fill in: the build takes the sign-in domain from `VITE_FIREBASE_AUTH_DOMAIN` and allows only it in an iframe, so rebuild after changing that value.

- Inline scripts are blocked. The app talks only to its own site, Firebase Authentication, Firestore, Google Calendar and Google Drive. If you add another service, add its address to the policy in `firebase.json`.
- The headers skip `/__/…`: these are the Firebase sign-in pages, and the app opens one of them in an iframe.
- On another hosting, set the same headers there: `firebase.json` works only on Firebase Hosting.
- `npm run dev` and `npm run preview` don't send these headers. To check a build with them, run `npm run build && npx firebase emulators:start --only hosting` and look for "Content Security Policy" errors in the browser console.

## Deploying with GitHub Actions

- **Checks** — lint, tests and build on every pull request and push to `main`.
- **Deploy** — publishes to Firebase Hosting. It runs only by hand: Actions → Deploy → Run workflow. It does not publish the Firestore rules.

Deploying needs these in Settings → Secrets and variables → Actions:

- variables: all values from `.env.local`, plus `FIREBASE_SITE_ID`;
- the `FIREBASE_SERVICE_ACCOUNT` secret: the JSON key of a service account with the **Firebase Hosting Admin** role.

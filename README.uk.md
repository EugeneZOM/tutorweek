![TutorWeek — розклад і оплати репетитора](public/og-image.jpg)

# TutorWeek

[English](README.md) · **Українська**

Безкоштовний застосунок для репетитора: розклад, оплати учнів і заробіток в одному місці.
Встановлюється на телефон із браузера, без App Store, і працює без інтернету.

**[Відкрити застосунок](https://tutorweek.web.app)** · [Як встановити](https://tutorweek.web.app/install) · [Специфікація](SPEC.md)

| Розклад | Учні | Фінанси |
|:---:|:---:|:---:|
| <img src="docs/screenshots/schedule.jpg" width="250" alt="Розклад: наступне заняття, дні народження, тиждень"> | <img src="docs/screenshots/students.jpg" width="250" alt="Список учнів із предметами та станом оплати"> | <img src="docs/screenshots/finance.jpg" width="250" alt="Фінанси: отримані гроші та заробіток за місяць"> |

<sub>На скриншотах вигадані демодані.</sub>

## Можливості

- **Розклад**, що складається сам із днів занять учня; перенесення та скасування в один дотик.
- **Оплати** поштучно й пакетами, борги та передоплати кожного учня.
- **Фінанси**: отримані гроші та заробіток за тиждень, місяць і рік.
- **Канікули й паузи**, дні народження, нотатки та контакти батьків.
- **Календар**: синхронізація з Google Calendar або файл `.ics`.
- **Резервні копії**, світла й темна теми, синхронізація через вхід Google.

## Технології

React · TypeScript · Vite · Tailwind CSS · Firebase (Auth, Firestore, Hosting) · PWA · Vitest

## Запуск локально

```bash
npm install
npm run dev:local   # локальний режим: дані лише в цьому браузері
```

`npm run dev` бере налаштування з `.env.local` і працює зі **справжньою базою**. Без `.env.local` обидві команди запускають локальний режим.

```bash
npm run lint    # без попереджень
npm test        # тести логіки оплат і фінансів
npm run build   # збірка в dist/
```

## Як вносити зміни

1. Нова гілка від свіжого `main`: `git switch main && git pull && git switch -c feature/назва`.
2. Розробка в `npm run dev:local`; для змін у `src/domain/` — тести.
3. `npm run lint && npm test && npm run build`.
4. Push гілки та pull request у `main`.
5. Merge, коли **Checks** зелені.
6. Публікація окремо: Actions → Deploy → Run workflow.

У `main` напряму не пушимо. GitHub це не блокує, тож це домовленість між нами.

Короткі повідомлення комітів англійською. Правила проєкту для людей і помічників — у [CLAUDE.md](CLAUDE.md). Раз на місяць Dependabot пропонує оновлення залежностей окремими pull request.

## Свій проєкт

Щоб опублікувати власну копію застосунку:

1. Створіть проєкт у [консолі Firebase](https://console.firebase.google.com) і додайте в нього вебзастосунок.
2. Увімкніть Authentication → Sign-in method → **Google** та створіть базу Firestore.
3. Скопіюйте приклади налаштувань і впишіть свої значення:

   ```bash
   cp .env.example .env.local
   cp .firebaserc.example .firebaserc
   ```

4. Увійдіть у Firebase і опублікуйте застосунок разом із правилами доступу:

   ```bash
   npx firebase login
   npm run build && npx firebase deploy
   ```

Обидва файли з вашими значеннями в git не потрапляють. Firebase CLI встановлено в проєкт, тому команди запускаються через `npx`.

- Для синхронізації з Google Calendar увімкніть [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) і додайте дозвіл `https://www.googleapis.com/auth/calendar.app.created` в Google Auth Platform → Data Access.
- ID сайту за замовчуванням збігається з ID проєкту.
- Якщо `VITE_FIREBASE_AUTH_DOMAIN` — не типовий `*.firebaseapp.com`, додайте домен в Authentication → Authorized domains, а `https://<домен>/__/auth/handler` — у дозволені redirect URI OAuth-клієнта.
- Правила доступу — `firestore.rules`: кожен бачить лише `users/{свій uid}/…`.

## GitHub Actions

- **Checks** — лінт, тести та збірка на кожен pull request і пуш у `main`.
- **Deploy** — публікація на Firebase Hosting. Запускається лише вручну: Actions → Deploy → Run workflow. Правила Firestore не публікує.

Для деплою в Settings → Secrets and variables → Actions потрібні:

- змінні (Variables): усі значення з `.env.local` та `FIREBASE_SITE_ID`;
- секрет `FIREBASE_SERVICE_ACCOUNT`: JSON-ключ сервісного акаунта з роллю **Firebase Hosting Admin**.

## Встановлення на iPhone

Safari → відкрити адресу застосунку → **Поділитися → На початковий екран**.
Далі застосунок відкривається як звичайна програма, працює без інтернету і синхронізується, щойно з'являється зв'язок.

## Структура

- `src/domain/` — чиста логіка без React: генерація занять з розкладу, списання оплат (FIFO), фінанси. Покрита тестами.
- `src/data/` — сховища: Firestore (з офлайн-кешем) або localStorage.
- `src/screens/` — екрани: розклад дня, учні, картка учня, фінанси.
- `firestore.rules` — кожен користувач бачить лише `users/{свій uid}/…`.

## Ліцензія

[MIT](LICENSE): код можна вільно використовувати, змінювати й поширювати, зокрема комерційно, якщо зберегти повідомлення про авторські права та текст ліцензії.

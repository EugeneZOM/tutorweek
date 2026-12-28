![TutorWeek — розклад і оплати репетитора](public/og-image.jpg)

# TutorWeek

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
- **Резервні копії**, світла й темна теми, синхронізація через вхід Google.

## Технології

React · TypeScript · Vite · Tailwind CSS · Firebase (Auth, Firestore, Hosting) · PWA · Vitest

## Запуск локально

```bash
npm install
npm run dev
```

Без `.env.local` застосунок працює в **локальному режимі**: дані зберігаються лише в цьому браузері.

```bash
npm test        # тести логіки оплат і фінансів
npm run build   # збірка в dist/
```

## Firebase

Проєкт: `teacher-space-179ac` (див. `.firebaserc`). Конфіг вебзастосунку — у `.env.local` (не в git; приклад — `.env.example`).
Firebase CLI встановлено в проєкт, тому команди запускаються через `npx`.

```bash
npx firebase login                      # один раз на комп’ютері
npm run build && npx firebase deploy     # опублікувати застосунок і правила доступу
```

- Застосунок: **https://tutorweek.web.app** (сайт `tutorweek` у проєкті Firebase, заданий у `firebase.json`).
- Для входу через Google `tutorweek.web.app` має бути в Authentication → Authorized domains, а `https://tutorweek.web.app/__/auth/handler` — у дозволених redirect URI OAuth-клієнта. `VITE_FIREBASE_AUTH_DOMAIN=tutorweek.web.app`.
- Вхід: Authentication → Sign-in method → **Google** має бути увімкнений.
- База Firestore: регіон `nam5`; правила — `firestore.rules` (кожен бачить лише `users/{свій uid}/…`).

## Встановлення на iPhone

Safari → відкрити адресу застосунку → **Поділитися → На початковий екран**.
Далі застосунок відкривається як звичайна програма, працює без інтернету і синхронізується, щойно з'являється зв'язок.

## Структура

- `src/domain/` — чиста логіка без React: генерація занять з розкладу, списання оплат (FIFO), фінанси. Покрита тестами.
- `src/data/` — сховища: Firestore (з офлайн-кешем) або localStorage.
- `src/screens/` — екрани: розклад дня, учні, картка учня, фінанси.
- `firestore.rules` — кожен користувач бачить лише `users/{свій uid}/…`.

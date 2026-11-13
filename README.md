# Teacher Space

PWA для репетитора: розклад, перенесення занять, оплати (поштучно й пакетами), баланси учнів і фінанси.
Правила підрахунків і модель даних — у [SPEC.md](SPEC.md).

## Запуск локально

```bash
npm install
npm run dev
```

Без Firebase-конфігурації застосунок працює в **локальному режимі**: дані зберігаються лише в цьому браузері.

```bash
npm test        # тести логіки оплат і фінансів
npm run build   # збірка в dist/
```

## Підключення Firebase (синхронізація між пристроями)

Усе на безкоштовному плані Spark.

1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project** (Google Analytics не потрібна).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
3. **Build → Firestore Database → Create database** → регіон `eur3` або `europe-central2` → *production mode*.
4. **Project settings → Your apps → Web (`</>`)** → зареєструвати застосунок і скопіювати конфіг.
5. Скопіювати `.env.example` у `.env.local` і заповнити значення з конфігу.
6. Встановити CLI і задеплоїти правила доступу та сам застосунок:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add            # вибрати створений проєкт
   npm run build && firebase deploy
   ```

7. Відкривати застосунок за адресою **`https://<project-id>.firebaseapp.com`** — це той самий домен, що й
   `authDomain`, тому вхід через Google працює і в iOS-застосунку з головного екрана.

## Встановлення на iPhone

Safari → відкрити адресу застосунку → **Поділитися → На початковий екран**.
Далі застосунок відкривається як звичайна програма, працює без інтернету і синхронізується, щойно з'являється зв'язок.

## Структура

- `src/domain/` — чиста логіка без React: генерація занять з розкладу, списання оплат (FIFO), фінанси. Покрита тестами.
- `src/data/` — сховища: Firestore (з офлайн-кешем) або localStorage.
- `src/screens/` — екрани: розклад дня, учні, картка учня, фінанси.
- `firestore.rules` — кожен користувач бачить лише `users/{свій uid}/…`.

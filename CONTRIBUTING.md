# Contributing

Bug reports and ideas are welcome as [issues](https://github.com/EugeneZOM/tutorweek/issues). For a larger change, open an issue first.

## Making a change

1. Fork the repository (outside contributors), then create a branch from a fresh `main`: `git switch main && git pull && git switch -c feature/name`.
2. Develop with `npm run dev:local`; add tests for changes in `src/domain/`.
3. `npm run lint && npm test && npm run build`.
4. Push the branch and open a pull request into `main`.
5. The maintainer merges it when **Checks** pass and publishes separately: Actions → Deploy → Run workflow.

We don't push to `main` directly. GitHub doesn't block it, so this is a convention.

Commit messages are short and in English. Project rules for people and AI assistants are in [CLAUDE.md](CLAUDE.md). Once a month Dependabot proposes dependency updates as separate pull requests.

## Rules

- UI texts exist in Ukrainian and English: add them to both `src/i18n/uk.ts` and `src/i18n/en.ts`, never inline. Read `t` while rendering, not into module constants.
- Billing and data model rules are in [SPEC.md](SPEC.md). Update it together with the change.
- Stored data must keep loading: don't rename or drop fields, storage keys or the backup format without a migration.
- No project IDs or keys in the repository: they belong in `.env.local` and `.firebaserc`.
- Never use real student data in code, tests, screenshots or issues.

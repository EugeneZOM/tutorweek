import { t } from '../i18n'
import { LanguagePicker } from '../ui/LanguagePicker'
import { Rich } from '../ui/Rich'
import { Card, Warning } from '../ui/kit'

const GITHUB = 'github.com/EugeneZOM/tutorweek/issues'

/** Public page at /privacy — no sign-in needed. */
export function PrivacyPage() {
  return (
    <div className="mx-auto min-h-dvh max-w-lg px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <header className="mb-6 flex animate-fade-up items-center gap-4">
        <img src="/icon-192.png" alt="" className="h-16 w-16 rounded-[18px] shadow-lg shadow-indigo-500/30" />
        <div>
          <h1 className="text-2xl leading-tight font-bold tracking-tight">{t.privacy.title}</h1>
          <p className="text-sm text-muted">{t.privacy.subtitle}</p>
        </div>
      </header>
      <div className="mb-4">
        <LanguagePicker size="sm" />
      </div>
      <main className="space-y-3">
        <Warning>
          <Rich text={t.privacy.draft} />
        </Warning>
        {t.privacy.sections.map((s) => (
          <Card key={s.title} className="space-y-2.5">
            <h2 className="font-bold">{s.title}</h2>
            {s.text.map((p) => (
              <p key={p} className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                <Rich
                  text={p}
                  bold="font-semibold text-slate-900 dark:text-white"
                  parts={{
                    github: (
                      <a href={`https://${GITHUB}`} target="_blank" rel="noreferrer" className="font-semibold break-words text-indigo-600 dark:text-indigo-400">
                        {GITHUB}
                      </a>
                    ),
                  }}
                />
              </p>
            ))}
          </Card>
        ))}
        <p className="px-1 text-xs text-muted">{t.privacy.updated}</p>
      </main>
      <a
        href="/"
        className="mt-6 flex min-h-14 w-full items-center justify-center rounded-2xl bg-linear-to-b from-indigo-600 to-indigo-700 text-base font-semibold text-white shadow-md shadow-indigo-500/25 transition active:scale-[0.97]"
      >
        {t.privacy.open}
      </a>
    </div>
  )
}

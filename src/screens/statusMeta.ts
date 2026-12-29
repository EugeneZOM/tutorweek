export const STATUS_META = {
  planned: { tone: 'indigo', bar: 'bg-indigo-500' },
  done: { tone: 'green', bar: 'bg-emerald-500' },
  cancelled: { tone: 'slate', bar: 'bg-slate-300 dark:bg-slate-600' },
  missed: { tone: 'amber', bar: 'bg-amber-400' },
  paused: { tone: 'slate', bar: 'bg-sky-300 dark:bg-sky-700' },
} as const

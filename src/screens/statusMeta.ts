export const STATUS_META = {
  planned: { label: 'Заплановано', tone: 'indigo', bar: 'bg-indigo-500' },
  done: { label: 'Проведено', tone: 'green', bar: 'bg-emerald-500' },
  cancelled: { label: 'Скасовано', tone: 'slate', bar: 'bg-slate-300 dark:bg-slate-600' },
  missed: { label: 'Пропуск', tone: 'amber', bar: 'bg-amber-400' },
  paused: { label: 'Канікули', tone: 'slate', bar: 'bg-sky-300 dark:bg-sky-700' },
} as const

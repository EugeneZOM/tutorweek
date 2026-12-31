import { useRef, type PointerEvent, type ReactNode } from 'react'
import { t } from '../i18n'
import { cx } from '../ui/format'
import { IconCalendar, IconChart, IconSettings, IconUsers } from '../ui/icons'
import { useKeyboardOpen } from '../ui/useKeyboardOpen'

export type Tab = 'day' | 'students' | 'finance' | 'settings'

const TABS: { id: Tab; icon: ReactNode }[] = [
  { id: 'day', icon: <IconCalendar className="h-6 w-6" /> },
  { id: 'students', icon: <IconUsers className="h-6 w-6" /> },
  { id: 'finance', icon: <IconChart className="h-6 w-6" /> },
  { id: 'settings', icon: <IconSettings className="h-6 w-6" /> },
]

export function TabBar({ tab, onSelect }: { tab: Tab; onSelect: (tab: Tab) => void }) {
  const typing = useKeyboardOpen()
  const barRef = useRef<HTMLDivElement>(null)
  const touch = useRef<{ id: number; index: number } | null>(null)

  /** The tab under the finger, the gaps and the rim of the bar included; undefined outside. */
  const tabAt = (e: PointerEvent) => {
    const box = barRef.current!.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) return undefined
    return Math.min(TABS.length - 1, Math.floor(((e.clientX - box.left) / box.width) * TABS.length))
  }

  return (
    <nav
      className={cx(
        'fixed left-0 right-(--scrollbar-gap) bottom-0 z-40 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-[opacity,visibility] duration-150',
        // the keyboard would lift the bar over the page
        typing && 'invisible opacity-0',
      )}
    >
      <div
        ref={barRef}
        // A finger that moves a little while tapping would start to scroll the page and the click would never come:
        // the bar doesn't scroll it and goes by where the finger is lifted. The click that may follow picks the same tab.
        onPointerDown={(e) => {
          const index = tabAt(e)
          touch.current = e.pointerType === 'mouse' || index === undefined ? null : { id: e.pointerId, index }
        }}
        onPointerUp={(e) => {
          const from = touch.current
          touch.current = null
          if (from && from.id === e.pointerId && tabAt(e) === from.index) onSelect(TABS[from.index].id)
        }}
        onPointerCancel={() => (touch.current = null)}
        className="relative mx-auto grid max-w-md touch-none grid-cols-4 rounded-[26px] bg-white/80 p-1.5 shadow-[0_8px_32px_-8px_rgb(15_23_42/0.25)] ring-1 ring-slate-900/5 backdrop-blur-xl dark:bg-slate-900/80 dark:ring-white/10"
      >
        <div
          className="absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-[20px] bg-indigo-50 transition-transform duration-[400ms] ease-(--ease-spring) dark:bg-indigo-500/15"
          style={{ transform: `translateX(${TABS.findIndex((item) => item.id === tab) * 100}%)` }}
        />
        {TABS.map((item) => (
          <button
            key={item.id}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => onSelect(item.id)}
            className={cx(
              'relative z-10 flex min-w-0 flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold tracking-tight transition-colors duration-300',
              tab === item.id ? 'text-indigo-600 dark:text-indigo-300' : 'text-muted',
            )}
          >
            <span className={cx('transition-transform duration-300 ease-(--ease-spring)', tab === item.id && '-translate-y-0.5 scale-110')}>{item.icon}</span>
            {t.tabs[item.id]}
          </button>
        ))}
      </div>
    </nav>
  )
}

import {
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { avatarColor, cx, fmtMoney, initials, amountText, amountValue, confirmAction, setConfirmListener, subscribeToasts, type ConfirmRequest, type ToastItem } from './format'
import { FOLD_MS } from './fold'
import { IconCheck, IconInfo, IconX } from './icons'
import { holdPlace } from './motion'
import { useSheetDrag } from './sheetDrag'
import { hasLayers, leaveLayer, openLayer, tabTarget } from './sheetStack'

// ---------- Sheet (bottom sheet with enter / exit animation) ----------

/** Counts open sheets so nested sheets / dialogs never leave the page locked. */
let openSheets = 0
function lockScroll() {
  if (openSheets++ > 0) return
  const root = document.documentElement
  // not clientWidth: on a short page it counts the place kept for the scrollbar
  const width = root.getBoundingClientRect().width
  document.body.style.overflow = 'hidden'
  // the backdrop covers the scrollbar's place too, the page keeps its width (see --scrollbar-gap in index.css)
  root.style.scrollbarGutter = 'auto'
  root.style.setProperty('--scrollbar-gap', `${root.getBoundingClientRect().width - width}px`)
}
function unlockScroll() {
  openSheets = Math.max(0, openSheets - 1)
  if (openSheets > 0) return
  const root = document.documentElement
  document.body.style.overflow = ''
  root.style.scrollbarGutter = ''
  root.style.removeProperty('--scrollbar-gap')
}

/** What had the focus when each open dialog appeared. */
const openersOf = new WeakMap<Element, HTMLElement[]>()

export function Sheet({
  title,
  subtitle,
  onClose,
  onClosing,
  children,
  variant = 'sheet',
  role = 'dialog',
  describedBy,
  unsaved = false,
}: {
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  /** as soon as it starts to close; `onClose` comes after the animation */
  onClosing?: () => void
  children: ReactNode | ((close: () => void) => ReactNode)
  variant?: 'sheet' | 'dialog'
  role?: 'dialog' | 'alertdialog'
  /** id of the text that explains the dialog; the subtitle by default */
  describedBy?: string
  /** something besides the text in the fields would be lost on closing */
  unsaved?: boolean
}) {
  const titleId = useId()
  const subtitleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  // read while rendering: an autoFocus field inside takes the focus before any effect runs
  const [openers] = useState(() => {
    const active = document.activeElement as HTMLElement | null
    if (!active) return []
    // opened from another sheet that may be gone by the time this one closes: fall back to its opener
    const host = active.closest('[aria-modal]')
    return [active, ...((host && openersOf.get(host)) ?? [])]
  })
  const [closing, setClosing] = useState(false)
  // over another sheet of the same colour, it takes a darker backdrop and an edge to tell them apart
  const [stacked] = useState(hasLayers)
  const onCloseRef = useRef(onClose)
  const onClosingRef = useRef(onClosing)
  const unsavedRef = useRef(unsaved)
  useEffect(() => {
    onCloseRef.current = onClose
    onClosingRef.current = onClosing
    unsavedRef.current = unsaved
  }, [onClose, onClosing, unsaved])

  const [layerId] = useState(() => Symbol())
  const close = useCallback(() => {
    leaveLayer(layerId)
    setClosing(true)
  }, [layerId])
  /** What each field held when the user came to it. */
  const [before] = useState(() => new Map<HTMLInputElement | HTMLTextAreaElement, string>())
  /** Fields the user typed in: the app fills some in by itself. */
  const [typed] = useState(() => new Set<EventTarget>())
  const asking = useRef(false)
  /** The user puts the sheet away; false if they stay. After saving, `close` is called right away. */
  const dismiss = useCallback(async () => {
    if (asking.current) return false
    if (unsavedRef.current || [...before].some(([field, value]) => typed.has(field) && field.value !== value)) {
      asking.current = true
      const ok = await confirmAction({ title: t.common.unsavedTitle, message: t.common.unsavedText, confirmLabel: t.common.close, cancelLabel: t.common.keepEditing })
      asking.current = false
      if (!ok) return false
    }
    close()
    return true
  }, [before, close, typed])
  // let the exit animation finish before the parent removes the sheet
  useEffect(() => {
    if (!closing) return
    onClosingRef.current?.()
    setTimeout(() => onCloseRef.current(), 210)
  }, [closing])

  useEffect(() => {
    const layer = openLayer(layerId)
    const panel = panelRef.current!
    openersOf.set(panel.parentElement!, openers)
    // the panel, not the first field: that would open the keyboard on a phone
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    // the panel's own events: React's would also bring those of a sheet opened from this one
    const remember = (field: EventTarget | null) => {
      if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && panel.contains(field) && !typed.has(field)) before.set(field, field.value)
    }
    const onFocus = (e: FocusEvent) => remember(e.target)
    remember(document.activeElement)
    const onInput = (e: Event) => e.target && typed.add(e.target)
    panel.addEventListener('focusin', onFocus)
    panel.addEventListener('input', onInput)
    const onKey = (e: KeyboardEvent) => {
      if (!layer.isTop()) return
      if (e.key === 'Escape') void dismiss()
      if (e.key !== 'Tab') return
      const all = panel.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
      const items = [...all].filter((el) => !el.matches(':disabled') && el.getClientRects().length > 0)
      const next = tabTarget(items, document.activeElement, e.shiftKey)
      if (next === undefined) return
      e.preventDefault()
      next?.focus()
    }
    window.addEventListener('keydown', onKey)
    lockScroll()
    return () => {
      window.removeEventListener('keydown', onKey)
      panel.removeEventListener('focusin', onFocus)
      panel.removeEventListener('input', onInput)
      layer.remove()
      unlockScroll()
      // later, so that a re-run of the effect (the panel stays) doesn't move the focus
      queueMicrotask(() => {
        if (panel.isConnected) return
        const opener = openers.find((el) => el.isConnected)
        // another dialog has the focus (one that replaced this one): don't pull it out from there
        const holder = document.activeElement?.closest('[aria-modal]')
        if (opener && (!holder || holder.contains(opener))) opener.focus({ preventScroll: true })
      })
    }
  }, [before, dismiss, layerId, openers, typed])

  const dialog = variant === 'dialog'
  const { dragged, handlers } = useSheetDrag(panelRef, dismiss)
  return createPortal(
    <div
      className={cx('fixed inset-0 z-50 flex justify-center', dialog ? 'items-center p-6' : 'items-end sm:items-center')}
      role={role}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={describedBy ?? (subtitle ? subtitleId : undefined)}
      // a closing sheet ignores taps: a second tap on "Save" would write the record twice
      onClickCapture={(e) => {
        if (!closing) return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div
        className={cx('absolute inset-0 backdrop-blur-[2px]', stacked ? 'bg-slate-950/60 dark:bg-black/65' : 'bg-slate-900/40', closing ? 'animate-backdrop-out' : 'animate-backdrop-in')}
        onClick={() => void dismiss()}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cx(
          'relative w-full overflow-y-auto overscroll-none outline-none bg-white shadow-2xl dark:bg-slate-900',
          stacked && 'dark:ring-1 dark:ring-slate-600',
          dialog
            ? cx('max-w-sm rounded-3xl p-6', closing ? 'animate-dialog-out' : 'animate-dialog-in')
            : cx(
                // the scroll padding keeps a focused field out from under the fixed header and SheetAction
                'max-h-[92dvh] max-w-lg scroll-pt-24 scroll-pb-32 rounded-t-[28px] sm:rounded-[28px]',
                closing ? 'animate-sheet-out' : !dragged && 'animate-sheet-in',
              ),
        )}
      >
        {/* the grab area: reaches the edges of the sheet and stays in place while the content scrolls and fades out under it */}
        <div
          {...(dialog ? undefined : handlers)}
          className={
            dialog
              ? 'mb-5'
              : 'sticky top-0 z-10 touch-none bg-white px-5 pb-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-[calc(100%-1px)] after:h-2.5 after:bg-linear-to-b after:from-white after:to-transparent dark:bg-slate-900 dark:after:from-slate-900'
          }
        >
          {!dialog && (
            <div data-grab className="-mx-5 cursor-grab pt-2 pb-3 active:cursor-grabbing">
              <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700" />
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-xl font-bold tracking-tight">{title}</h2>
              {subtitle && <div id={subtitleId} className="mt-0.5 text-sm text-muted">{subtitle}</div>}
            </div>
            {!dialog && (
              <button
                onClick={() => void dismiss()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-muted transition active:scale-90 dark:bg-slate-800"
                aria-label={t.common.close}
              >
                <IconX className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
        </div>
        <div className={cx(!dialog && 'isolate px-5 pt-2 pb-(--sheet-bottom)')}>
          {typeof children === 'function' ? children(close) : children}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * The main button of a sheet: stays at the bottom while the content above it scrolls.
 * Must be a direct child of the block with the sheet's content; what follows it shows up at the end of the scroll.
 * On a very low screen it scrolls along, to leave room for the fields.
 */
export function SheetAction({ children }: { children: ReactNode }) {
  return (
    <div
      className={cx(
        'sticky bottom-0 -mx-5 -mt-3 bg-white px-5 pt-3 pb-(--sheet-bottom) dark:bg-slate-900 [@media(max-height:480px)]:relative',
        'before:pointer-events-none before:absolute before:inset-x-0 before:bottom-[calc(100%-1px)] before:h-2.5 before:bg-linear-to-t before:from-white before:to-transparent dark:before:from-slate-900',
        // its bottom padding lies over the sheet's own, or under what follows
        '-mb-(--sheet-bottom) not-last:-mb-[calc(var(--sheet-bottom)-1.25rem)] [&~*]:relative',
      )}
    >
      {children}
    </div>
  )
}

// ---------- Buttons & inputs ----------

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'
const variants: Record<Variant, string> = {
  primary:
    'bg-linear-to-b from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-500/25 disabled:from-indigo-300 disabled:to-indigo-300 disabled:shadow-none dark:disabled:from-indigo-900 dark:disabled:to-indigo-900',
  success: 'bg-linear-to-b from-emerald-700 to-emerald-800 text-white shadow-md shadow-emerald-500/25',
  secondary: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100',
  danger: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  ghost: 'text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-800',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'lg' | 'sm' }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-all duration-150 active:scale-[0.97] disabled:active:scale-100',
        size === 'lg' && 'min-h-14 px-5 text-base',
        size === 'md' && 'min-h-12 px-4 text-[15px]',
        size === 'sm' && 'min-h-9 rounded-xl px-3 text-sm',
        variants[variant],
        className,
      )}
    />
  )
}

/**
 * Labelled form field. Wraps a single text input in <label> (tap on the label focuses it);
 * groups of buttons get a plain block — a <label> would forward taps in the gaps to the first button.
 */
export function Field({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  const single = isValidElement(children) && (children.type === Input || children.type === Select || children.type === MoneyInput)
  const Tag = single ? 'label' : 'div'
  return (
    <Tag className="block min-w-0">
      <span className="mb-1.5 block text-[13px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs leading-snug text-muted">{hint}</span>}
    </Tag>
  )
}

const inputCls =
  'block w-full min-w-0 min-h-12 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-800 dark:focus:bg-slate-800'

export function Input(props: ComponentProps<'input'>) {
  return <input {...props} className={cx(inputCls, props.className)} />
}

/**
 * Non-negative amount input: accepts only digits and one decimal separator (comma or dot).
 * `value` / `onValue` are strings so a half-typed "12," is preserved.
 */
export function MoneyInput({
  value,
  onValue,
  integer,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: string; onValue: (v: string) => void; integer?: boolean }) {
  const [typed, setTyped] = useState(value)
  // the text as typed ("1,500") stays while it means the value; a value set from outside replaces it
  const shown = !integer && amountValue(typed) === value ? typed : value
  return (
    <Input
      {...props}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      value={shown}
      onChange={(e) => {
        if (integer) return onValue(e.target.value.replace(/[^\d]/g, ''))
        const next = amountText(e.target.value)
        setTyped(next)
        onValue(amountValue(next))
      }}
    />
  )
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputCls, props.className)} />
}

/** Segmented control with a sliding highlight. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  size?: 'md' | 'sm'
}) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value))
  const n = options.length
  return (
    <div role="group" className="relative isolate grid rounded-2xl bg-slate-200/60 p-1 dark:bg-slate-800" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      <div
        className="absolute top-1 bottom-1 left-1 rounded-xl bg-white shadow-sm transition-transform duration-300 ease-(--ease-spring) dark:bg-slate-600"
        style={{ width: `calc((100% - 0.5rem) / ${n})`, transform: `translateX(${idx * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'relative z-10 rounded-xl px-1 font-semibold transition-colors',
            size === 'md' ? 'min-h-10 text-sm' : 'min-h-8 text-[13px]',
            value === o.value ? 'text-slate-900 dark:text-white' : 'text-muted',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Wrapping chips, single choice. */
export function Chips<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T | null
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-10 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
            value === o.value
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------- Display ----------

type Tone = 'slate' | 'green' | 'red' | 'amber' | 'indigo'
const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  red: 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
}

export function Badge({ tone = 'slate', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', tones[tone], className)}>{children}</span>
}

export function Card({
  children,
  className,
  onClick,
  delay,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
  /** stagger index for the entrance animation */
  delay?: number
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      style={delay !== undefined ? { animationDelay: `${Math.min(delay, 10) * 45}ms` } : undefined}
      className={cx(
        className?.includes('p-0') ? '' : 'p-4',
        'block w-full rounded-3xl bg-white text-left shadow-[0_1px_2px_rgb(15_23_42/0.04),0_8px_24px_-12px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/5',
        delay !== undefined && 'animate-fade-up',
        onClick && 'transition-transform duration-150 active:scale-[0.98]',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

export function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div className="flex min-h-9 items-center justify-between px-1">
        <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return (
    // decorative: the name is always written next to it
    <div
      aria-hidden="true"
      className={cx('flex shrink-0 items-center justify-center rounded-2xl bg-linear-to-br font-bold text-white shadow-sm', avatarColor(name))}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(name)}
    </div>
  )
}

/** Animated count-up number. */
function useCountUp(value: number, duration = 650) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setShown(p < 1 ? a + (value - a) * eased : value)
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      from.current = value
    }
  }, [value, duration])
  // whole hryvnias while it runs, the exact figure once it stops
  return shown === value ? value : Math.round(shown)
}

export function AnimatedMoney({ value }: { value: number }) {
  const n = useCountUp(value)
  return <>{fmtMoney(n)}</>
}

/** Card title with an (i) button; the explanation opens full-width below the title. */
export function InfoTitle({ title, info, light }: { title: ReactNode; info: ReactNode; light?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div className={cx('text-[13px] font-semibold', light ? 'text-white' : 'text-muted')}>{title}</div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setOpen(!open)
          }}
          className={cx(
            'relative -mt-0.5 -mr-1 inline-flex h-7 w-7 after:absolute after:-inset-2 shrink-0 items-center justify-center rounded-full transition active:scale-90',
            light ? (open ? 'bg-black/20 text-white' : 'text-white') : open ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950' : 'text-muted',
          )}
          aria-label={t.info}
          aria-expanded={open}
        >
          <IconInfo className="h-4.5 w-4.5" />
        </button>
      </div>
      <Fold open={open}>
        <div className="pt-2 pb-1">
          <p
            className={cx(
              'rounded-2xl p-3 text-xs leading-relaxed',
              light ? 'bg-black/20 text-white' : 'bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
            )}
          >
            {info}
          </p>
        </div>
      </Fold>
    </div>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone,
  info,
  delay,
}: {
  label: string
  value: number
  sub?: ReactNode
  tone?: 'red' | 'green'
  info?: ReactNode
  delay?: number
}) {
  return (
    <Card delay={delay}>
      {info ? (
        <InfoTitle title={label} info={info} />
      ) : (
        <div className="text-[13px] leading-tight font-semibold text-muted">{label}</div>
      )}
      <div
        className={cx(
          'mt-2 text-2xl font-bold tracking-tight tabular-nums',
          tone === 'red' && 'text-rose-700 dark:text-rose-400',
          tone === 'green' && 'text-emerald-700 dark:text-emerald-400',
        )}
      >
        <AnimatedMoney value={value} />
      </div>
      {sub && <div className="mt-1 text-xs leading-snug text-muted">{sub}</div>}
    </Card>
  )
}

export function Empty({ icon, scene, title, children, action }: { icon?: ReactNode; /** a picture instead of the icon */ scene?: ReactNode; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="animate-fade-up rounded-3xl border-2 border-dashed border-slate-200 px-6 py-8 text-center dark:border-slate-800">
      {scene && <div className="mx-auto -mt-3 mb-2 w-40">{scene}</div>}
      {!scene && icon && <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-muted dark:bg-slate-800">{icon}</div>}
      {title && <div className="font-semibold text-slate-700 dark:text-slate-200">{title}</div>}
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** Part of a page that unfolds and folds away; `children` stay the same when closed. Padding belongs inside: it would not fold. */
export function Fold({ open, className, children }: { open: boolean; className?: string; children: ReactNode }) {
  const [state, setState] = useState<'closed' | 'moving' | 'open'>(open ? 'open' : 'closed')
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    setState('moving')
  }
  useEffect(() => {
    if (state !== 'moving') return
    const timer = setTimeout(() => setState(open ? 'open' : 'closed'), FOLD_MS)
    return () => clearTimeout(timer)
  }, [state, open])
  if (state === 'closed') return null
  return (
    <div className={cx('grid', state === 'moving' && (open ? 'animate-fold-in' : 'animate-fold-out'))} inert={!open}>
      {/* once open, shadows of cards inside may stick out */}
      <div className={cx('min-h-0 min-w-0', state === 'moving' && 'overflow-hidden', className)}>{children}</div>
    </div>
  )
}

/** Under a shortened list: shows the rest of it and folds it back. */
export function ShowMore({ open, onToggle, more, less }: { open: boolean; onToggle: (open: boolean) => void; more: ReactNode; less: ReactNode }) {
  return (
    <button
      className="min-h-11 w-full text-sm font-medium text-indigo-600 dark:text-indigo-400"
      aria-expanded={open}
      onClick={(e) => {
        // folding a long list pulls the page up from under the user: stay at its end
        if (open) holdPlace(e.currentTarget, FOLD_MS + 60)
        onToggle(!open)
      }}
    >
      {open ? less : more}
    </button>
  )
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-2xl bg-indigo-50/80 p-3.5 text-[13px] leading-relaxed text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
      <IconInfo className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
      <div className="min-w-0 text-pretty wrap-anywhere">{children}</div>
    </div>
  )
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="animate-fade-in rounded-2xl bg-amber-50 p-3.5 text-[13px] leading-relaxed text-pretty wrap-anywhere text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
      {children}
    </div>
  )
}

// ---------- Global hosts ----------

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([])
  useEffect(() => subscribeToasts(setItems), [])
  const spoken = (error: boolean) => items.filter((i) => !i.leaving && (i.tone === 'error') === error).map((i) => <p key={i.id}>{i.text}</p>)
  return (
    <>
    {/* live regions stay mounted: screen readers miss one that appears together with its text */}
    <div className="sr-only" role="status" aria-atomic="false">
      {spoken(false)}
    </div>
    <div className="sr-only" role="alert" aria-atomic="false">
      {spoken(true)}
    </div>
    <div aria-hidden="true" className="pointer-events-none fixed left-0 right-(--scrollbar-gap) top-0 z-[60] flex flex-col items-center gap-2 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))]">
      {items.map((t) => (
        <div
          key={t.id}
          className={cx(
            'flex items-center gap-2.5 rounded-full bg-slate-900/90 py-2.5 pr-5 pl-3 text-sm font-medium text-white shadow-xl backdrop-blur dark:bg-white/95 dark:text-slate-900',
            t.leaving ? 'animate-toast-out' : 'animate-toast-in',
          )}
        >
          <span className={cx('flex h-6 w-6 animate-pop items-center justify-center rounded-full font-bold text-white', t.tone === 'error' ? 'bg-rose-600' : 'bg-emerald-700')}>
            {t.tone === 'error' ? '!' : <IconCheck className="h-4 w-4" strokeWidth={2.6} />}
          </span>
          {t.text}
        </div>
      ))}
    </div>
    </>
  )
}

export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null)
  useEffect(() => {
    setConfirmListener(setReq)
    return () => setConfirmListener(null)
  }, [])
  const messageId = useId()
  if (!req) return null
  const done = (ok: boolean) => {
    req.resolve(ok)
    setReq(null)
  }
  return (
    <Sheet variant="dialog" role="alertdialog" describedBy={req.message ? messageId : undefined} title={req.title} onClose={() => done(false)}>
      {(close) => (
        <div className="space-y-5">
          {req.message && <p id={messageId} className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">{req.message}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button autoFocus onClick={close}>
              {req.cancelLabel ?? t.common.no}
            </Button>
            <Button
              variant={req.danger ? 'danger' : 'primary'}
              className={req.danger ? 'bg-rose-600! text-white! dark:bg-rose-600!' : ''}
              onClick={() => {
                req.resolve(true)
                close()
              }}
            >
              {req.confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

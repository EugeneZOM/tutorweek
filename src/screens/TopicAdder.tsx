import { useRef } from 'react'
import { parseTopics } from '../domain/goals'
import { t } from '../i18n'
import { IconPlus } from '../ui/icons'
import { Input } from '../ui/kit'

/**
 * One line for a new topic. Enter or "+" adds it and leaves the field ready for the next one;
 * several pasted lines become a topic each. The text not added yet is the parent's to keep.
 */
export function TopicAdder({ text, onText, onAdd, autoFocus }: { text: string; onText: (text: string) => void; onAdd: (titles: string[]) => void; autoFocus?: boolean }) {
  const field = useRef<HTMLInputElement>(null)
  const add = (from: string) => {
    const titles = parseTopics(from)
    if (titles.length > 0) onAdd(titles)
    onText('')
    // the keyboard stays for the next topic
    field.current?.focus()
  }
  return (
    <div className="flex items-center gap-2">
      <Input
        ref={field}
        autoFocus={autoFocus}
        value={text}
        enterKeyHint="done"
        aria-label={t.goals.addTopic}
        placeholder={t.goals.topicPlaceholder}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          add(text)
        }}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData('text')
          // a line break at the very end is only how the line was copied
          if (!/[\r\n]/.test(pasted.trim())) return
          e.preventDefault()
          const { selectionStart, selectionEnd } = e.currentTarget
          add((text.slice(0, selectionStart ?? text.length) + pasted + text.slice(selectionEnd ?? text.length)).replace(/\r\n?/g, '\n'))
        }}
      />
      <button
        type="button"
        aria-label={t.goals.addTopic}
        disabled={!text.trim()}
        // the field keeps the focus, or the keyboard would close
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => add(text)}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white transition active:scale-95 disabled:bg-slate-100 disabled:text-muted dark:disabled:bg-slate-800"
      >
        <IconPlus className="h-5 w-5" />
      </button>
    </div>
  )
}

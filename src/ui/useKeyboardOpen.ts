import { useEffect, useState } from 'react'

/** Fields that bring up the on-screen keyboard. */
const TYPED = 'textarea, input:not([type=checkbox], [type=radio], [type=file], [type=date], [type=time], [type=color], [type=range])'
/** The keyboard takes at least this much of the screen, px; the browser's own bars take less. */
const KEYBOARD_MIN = 120

/** On a touch screen: is something being typed with the on-screen keyboard? */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return
    const view = window.visualViewport
    const typing = () => !!document.activeElement?.matches(TYPED)
    /** height of the screen without the keyboard */
    let full = view?.height ?? 0
    let seen = false
    const onFocus = () => {
      // the next field may take the focus right away
      requestAnimationFrame(() => {
        if (!typing()) seen = false
        setOpen(typing())
      })
    }
    // Android puts the keyboard away with its "back" gesture, and the field keeps the focus
    const onResize = () => {
      if (!view) return
      if (!typing()) {
        full = view.height
        return
      }
      const covered = full - view.height > KEYBOARD_MIN
      if (covered) seen = true
      if (covered || seen) setOpen(covered)
    }
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', onFocus)
    view?.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', onFocus)
      view?.removeEventListener('resize', onResize)
    }
  }, [])
  return open
}

import { useEffect, useState } from 'react'
import { BookScene } from '../ui/scenes'

/** A wait shorter than this needs no picture, ms. */
const PATIENCE = 500
/** Loading goes in steps, each with a splash of its own: together they are one wait. */
let since = 0
let shown = 0
let lastShown = -Infinity

export function Splash() {
  const [delay] = useState(() => {
    const now = performance.now()
    if (shown === 0 && now - lastShown > 400) since = now
    // below zero the book is there from the start
    return PATIENCE - (now - since)
  })
  useEffect(() => {
    shown++
    return () => {
      shown--
      lastShown = performance.now()
    }
  }, [])
  const style = { animationDelay: `${Math.round(delay)}ms` }
  return (
    <div className="grid h-dvh place-items-center *:col-start-1 *:row-start-1">
      <img src="/icon-192.png" alt="" style={style} className="h-16 w-16 animate-fade-away rounded-[18px]" />
      <div style={style} className="w-52 animate-fade-in">
        <BookScene />
      </div>
    </div>
  )
}

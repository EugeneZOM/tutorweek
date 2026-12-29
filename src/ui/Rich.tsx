import { Fragment, type ReactNode } from 'react'

/** Renders a translated string: `**text**` is bold, `{name}` is replaced with `parts[name]`. */
export function Rich({ text, parts, bold }: { text: string; parts?: Record<string, ReactNode>; bold?: string }) {
  const render = (s: string) =>
    s.split(/\{(\w+)\}/).map((piece, i) => <Fragment key={i}>{i % 2 ? parts?.[piece] : piece}</Fragment>)
  return (
    <>
      {text.split('**').map((piece, i) => (
        <Fragment key={i}>{i % 2 ? <b className={bold}>{render(piece)}</b> : render(piece)}</Fragment>
      ))}
    </>
  )
}

import { pageLink } from './navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Link2, ArrowUpRight } from 'lucide-react'
import { clipLink, numberOf, two } from './data'
import type { Clip } from '../core/types.ts'

export function External({
  href,
  children,
  className = '',
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <a className={'external ' + className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={14} aria-hidden />
    </a>
  )
}

export { Select } from './select'

export function CopyButton({
  text,
  label = 'Copy link',
  iconOnly = false,
}: {
  text?: string
  label?: string
  iconOnly?: boolean
}) {
  const [message, setMessage] = useState('')
  const [manual, setManual] = useState('')
  const offlinePath = text === undefined && location.protocol === 'file:'
  const title = message || (offlinePath ? 'Copy page path' : label)
  const timer = useRef<number>(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  async function copy() {
    // A copied file URL would expose a private path on the reader's machine.
    const value = text ?? pageLink(offlinePath)
    try {
      await navigator.clipboard.writeText(value)
      setMessage('Copied')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setMessage(''), 1800)
    } catch {
      setManual(value)
    }
  }
  const Icon = message ? Check : text ? Copy : Link2
  return (
    <>
      <button
        type="button"
        className={'button quiet copy ' + (iconOnly ? 'square' : '')}
        onClick={copy}
        aria-label={title}
        title={title}
      >
        <Icon size={16} aria-hidden />
        {!iconOnly && title}
      </button>
      <span role="status" className="sr">
        {message}
      </span>
      {manual && (
        <label className="manual">
          Select and copy
          <textarea
            rows={manual.includes('\n') ? 4 : 1}
            value={manual}
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={() => setManual('')}
          />
        </label>
      )}
    </>
  )
}

export function ClipNumber({ clip }: { clip: Clip }) {
  return <span className="mono">Clip {numberOf(clip)}</span>
}
export function ClipLink({ clip, children }: { clip: Clip; children?: ReactNode }) {
  return (
    <a className="clip-link" href={clipLink(clip)}>
      {children ?? clip.title}
      <ArrowUpRight size={16} aria-hidden />
    </a>
  )
}
export function Counter({ current, total }: { current: number; total: number }) {
  return (
    <span className="mono counter">
      {two(current)} <span>/ {two(total)}</span>
    </span>
  )
}

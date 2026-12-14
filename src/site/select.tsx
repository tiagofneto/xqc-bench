import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import './select.css'

type Choice = { label: string; value: string }
type Props = {
  label: string
  value: string
  options: (Choice | string)[]
  onChange: (value: string) => void
  icon?: ReactNode
}

// Keep keyboard focus on the control. The popup lives outside scrolling
// containers so even the last recording can be reached on a narrow screen.
export function Select({ label, value, options, onChange, icon }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const search = useRef({ key: '', time: 0 })
  const choices = options.map((o) => (typeof o === 'string' ? { label: o, value: o } : o))
  const selected = Math.max(
    0,
    choices.findIndex((o) => o.value === value),
  )
  const open = cursor !== null
  const active = cursor ?? selected

  useLayoutEffect(() => {
    if (!open) return
    const anchor = button.current!
    const list = menu.current!
    function position() {
      const r = anchor.getBoundingClientRect()
      const pad = 10
      const gap = 6
      const width = document.documentElement.clientWidth
      const height = document.documentElement.clientHeight
      if (r.bottom < 0 || r.top > height) {
        setCursor(null)
        return
      }
      const below = height - r.bottom - gap - pad
      const above = r.top - gap - pad
      const flip = below < Math.min(list.scrollHeight + 2, 300) && above > below
      const style = list.style
      style.minWidth = Math.min(width - 2 * pad, Math.max(r.width, 164)) + 'px'
      style.maxHeight = Math.min(318, Math.max(48, flip ? above : below)) + 'px'
      const left = r.left + r.width / 2 > width / 2 ? r.right - list.offsetWidth : r.left
      style.left = Math.max(pad, Math.min(left, width - pad - list.offsetWidth)) + 'px'
      style.top = (flip ? r.top - gap - list.offsetHeight : r.bottom + gap) + 'px'
      list.dataset.side = flip ? 'above' : 'below'
    }
    function dismiss(event: Event) {
      const node = event.target as Node
      if (!anchor.contains(node) && !list.contains(node)) setCursor(null)
    }
    const observer = new ResizeObserver(position)
    observer.observe(anchor)
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('focusin', dismiss)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('focusin', dismiss)
      search.current.key = ''
    }
  }, [open])

  useLayoutEffect(() => {
    const list = menu.current
    if (!list) return
    const item = list.children[active] as HTMLElement
    if (!item) return
    if (item.offsetTop < list.scrollTop + 4) list.scrollTop = item.offsetTop - 4
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight - 4)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 4
  }, [active, open])

  function choose(i: number) {
    setCursor(null)
    button.current?.focus({ preventScroll: true })
    if (value !== choices[i].value) onChange(choices[i].value)
  }

  function keydown(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key
    if (key === 'Tab') {
      setCursor(null)
      return
    }
    if (event.ctrlKey || event.metaKey) return
    if (key === 'Escape') {
      if (!open) return
      setCursor(null)
    } else if (key === ' ' || key === 'Enter') {
      if (open) choose(active)
      else setCursor(selected)
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const step = key === 'ArrowDown' ? 1 : -1
      setCursor(open ? Math.max(0, Math.min(choices.length - 1, active + step)) : selected)
    } else if (key === 'Home' || key === 'End') {
      setCursor(key === 'Home' ? 0 : choices.length - 1)
    } else if (key.length === 1 && !event.altKey) {
      const now = performance.now()
      const prefix = now - search.current.time < 650 ? search.current.key : ''
      const char = key.toLowerCase()
      const query = prefix === char ? char : prefix + char
      search.current = { key: query, time: now }
      const start = active + (query.length === 1 ? 1 : 0)
      for (let i = 0; i < choices.length; i++) {
        const index = (start + i) % choices.length
        if (choices[index].label.toLowerCase().startsWith(query)) {
          setCursor(index)
          break
        }
      }
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <>
      <button
        type="button"
        className="select"
        ref={button}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onClick={() => setCursor(open ? null : selected)}
        onKeyDown={keydown}
      >
        {icon}
        <span className="select-value">{choices[selected].label}</span>
        <ChevronDown className="select-chevron" size={15} aria-hidden />
      </button>
      {open &&
        createPortal(
          <div className="choice-menu" ref={menu} role="listbox" aria-label={label} id={id}>
            {choices.map((o, i) => (
              <div
                role="option"
                key={o.value}
                id={id + '-' + i}
                aria-selected={i === selected}
                data-active={i === active || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse' && active !== i) setCursor(i)
                }}
                onClick={() => choose(i)}
              >
                <span>{o.label}</span>
                {selected === i && <Check size={15} aria-hidden />}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}

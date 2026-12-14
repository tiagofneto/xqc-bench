import { useEffect, type ReactNode, type RefObject } from 'react'
import { RotateCcw } from 'lucide-react'
import type { PlayHandle } from './playback'
import './replay-control.css'

export type WritingPlayer = RefObject<PlayHandle | null>

export function TranscriptLabel({
  field,
  player,
  children,
}: {
  field: string
  player: WritingPlayer
  children: ReactNode
}) {
  useEffect(() => {
    function replay(e: KeyboardEvent) {
      if (
        e.code !== 'KeyR' ||
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.isComposing ||
        e.defaultPrevented ||
        e.getModifierState('AltGraph')
      )
        return
      e.preventDefault()
      if (!e.repeat) player.current?.playFrom(0, { scroll: false })
    }
    window.addEventListener('keydown', replay)
    return () => window.removeEventListener('keydown', replay)
  }, [player])
  return (
    <div className="writing-head">
      <label htmlFor={field}>{children}</label>
      <span className="writing-keys">
        <button
          type="button"
          className="writing-replay"
          aria-label="Replay audio"
          aria-keyshortcuts="Alt+R"
          title="Replay audio (Alt + R)"
          onPointerDown={(e) => {
            // Keep the text selection and the on-screen keyboard while listening.
            const active = document.activeElement
            if (active instanceof HTMLTextAreaElement && e.currentTarget.form?.contains(active))
              e.preventDefault()
          }}
          onClick={() => player.current?.playFrom(0, { scroll: false })}
        >
          <RotateCcw size={14} aria-hidden /> Replay
        </button>
        <kbd aria-hidden>Alt R</kbd>
      </span>
    </div>
  )
}

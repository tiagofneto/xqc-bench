import { useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Headphones, Play, RotateCcw, X } from 'lucide-react'
import { duration, type Clip } from '../core/types'
import { exchanges } from './data'
import { BlindAudio, type PlayHandle } from './playback'
import { External } from './shared'
import './exchange.css'

export function Exchange({ clip, pause }: { clip: Clip; pause: () => void }) {
  const row = exchanges[clip.id]
  const original = row.source === clip.source
  const start = row.matchSample / 16000
  const end = start + duration(clip)
  const total = (row.endMs - row.startMs) / 1000
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const player = useRef<PlayHandle>(null)
  const [visible, show] = useState(false)
  const url = new URL('https://www.youtube.com/watch')
  url.searchParams.set('v', row.source)
  url.searchParams.set('t', Math.floor(row.startMs / 1000) + 's')

  function open() {
    pause()
    // Mount only while open, and start within this user gesture on mobile.
    flushSync(() => show(true))
    dialog.current?.showModal()
    player.current?.playFrom(0)
  }
  return (
    <>
      <button
        type="button"
        className="hear-context"
        ref={trigger}
        aria-haspopup="dialog"
        onClick={open}
        title="Hear the surrounding recording"
      >
        <Headphones size={14} /> Hear context
      </button>
      {visible &&
        createPortal(
          <dialog
            className="exchange"
            aria-labelledby="exchange-heading"
            ref={dialog}
            onClick={(event) => {
              if (event.target === event.currentTarget) dialog.current?.close()
            }}
            onClose={() => {
              player.current?.pause()
              show(false)
              trigger.current?.focus({ preventScroll: true })
            }}
          >
            <div>
              <header>
                <div>
                  <div className="kicker">
                    {original ? 'Longer recording' : 'Alternate source'} · {total.toFixed(2)}s
                  </div>
                  <h2 id="exchange-heading">{clip.title}</h2>
                </div>
                <button
                  type="button"
                  className="square"
                  aria-label="Close context"
                  onClick={() => dialog.current?.close()}
                >
                  <X size={20} />
                </button>
              </header>
              <p>{row.note}</p>
              <BlindAudio
                ref={player}
                audio={{
                  source: './exchanges/' + clip.id + '.wav',
                  samples: row.samples,
                  total,
                  segment: [start, end],
                  label: 'Context recording',
                }}
              />
              <div className="segment-key number">
                <span>
                  {original ? 'Benchmark clip' : 'Same passage'} · {start.toFixed(2)}–
                  {end.toFixed(2)}s
                </span>
              </div>
              <div className="actions">
                <button
                  className="button outline"
                  type="button"
                  onClick={() => player.current?.playFrom(0)}
                >
                  <RotateCcw size={14} /> Play all
                </button>
                <button
                  className="button outline"
                  type="button"
                  onClick={() => player.current?.playFrom(start * 1000)}
                >
                  <Play size={12} fill="currentColor" /> From {start.toFixed(2)}s
                </button>
              </div>
              <p className="context-source">
                {original
                  ? 'The models heard only the shorter clip.'
                  : 'This is another upload of the same exchange. The models received the shorter recording from the clip page.'}{' '}
                {clip.reference === null && 'This clip remains unscored. '}
                <External href={url.href}>Open source</External>
              </p>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  )
}

import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Captions,
  Maximize,
  ListVideo,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { timing } from './data'
import { filmRound } from '../core/challenge.ts'
import { recoverBufferedPlayback } from './buffering'
import { videoSource } from './streams'
import './film.css'

const lengthSeconds = 42

export function Film({ captions }: { captions: string }) {
  const panel = useRef<HTMLDialogElement>(null)
  const control = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const [visible, show] = useState(false)
  const open = () => {
    document
      .querySelectorAll<HTMLMediaElement>('.feature video, .feature audio')
      .forEach((m) => m.pause())
    show(true)
    panel.current?.showModal()
    close.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <button
        type="button"
        className="button outline watch"
        aria-haspopup="dialog"
        ref={control}
        onClick={open}
      >
        <Play size={14} fill="currentColor" aria-hidden /> Watch film{' '}
        <span>{timing(lengthSeconds)}</span>
      </button>
      <dialog
        className="film"
        ref={panel}
        aria-labelledby="film-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) panel.current?.close()
        }}
        onClose={() => {
          show(false)
          control.current?.focus({ preventScroll: true })
        }}
      >
        <div className="film-head">
          <img alt="" width="24" height="24" src="./mark.svg" />
          <h2 id="film-title">xQc Bench</h2>

          <button
            type="button"
            ref={close}
            className="square"
            aria-label="Close film"
            onClick={() => panel.current?.close()}
          >
            <X size={21} />
          </button>
        </div>
        {visible && <Movie track={captions} />}
        <div className="film-actions">
          <a className="text-button" href="#/clips" onClick={() => panel.current?.close()}>
            <ListVideo size={17} aria-hidden /> Explore clips
          </a>
          <a
            className="button primary"
            href={'#/challenge/' + filmRound}
            onClick={() => panel.current?.close()}
          >
            Test yourself <ArrowRight size={16} aria-hidden />
          </a>
        </div>
      </dialog>
    </>
  )
}

// Transport sits below the frame. Browser controls would cover the model output.
function Movie({ track }: { track: string }) {
  const view = useRef<HTMLDivElement>(null)
  const player = useRef<HTMLVideoElement>(null)
  const [source] = useState(() => videoSource('./overview/film.mp4'))
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(true)
  const [muted, mute] = useState(false)
  const [captions, setCaptions] = useState(false)
  const [position, setPosition] = useState(0)
  const [end, setEnd] = useState(lengthSeconds)
  const PlayPause = paused ? Play : Pause
  const label = paused ? 'Play film' : 'Pause film'

  useEffect(() => {
    const v = player.current
    if (!v) return
    const cleanup = recoverBufferedPlayback(v)
    void v.play().catch(() => {})
    return () => {
      cleanup()
      v.pause()
    }
  }, [])

  function toggle() {
    const v = player.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  }

  return (
    <div className="film-frame" ref={view}>
      <div className="film-picture">
        <video
          ref={player}
          aria-label="xQc Bench overview"
          src={source}
          poster="./overview/poster.webp"
          playsInline
          muted={muted}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            setEnd(v.duration)
            setCaptions(v.textTracks[0]?.mode === 'showing')
          }}
          onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
          onError={() => setFailed(true)}
        >
          <track label="English" kind="captions" srcLang="en" src={track} />
        </video>
        <button
          type="button"
          className="film-surface"
          onClick={toggle}
          tabIndex={-1}
          aria-label={paused ? 'Play video' : 'Pause video'}
        />
      </div>
      {failed ? (
        <p role="alert">Playback failed. Reopen the film to try again.</p>
      ) : (
        <div className="film-controls">
          <button type="button" title={label} aria-label={label} onClick={toggle}>
            <PlayPause size={17} fill="currentColor" />
          </button>
          <input
            type="range"
            min={0}
            max={end}
            value={position}
            step="0.1"
            aria-label="Seek film"
            aria-valuetext={timing(position) + ' of ' + timing(end)}
            onChange={(event) => {
              const time = event.target.valueAsNumber
              if (player.current) player.current.currentTime = time
              setPosition(time)
            }}
          />
          <span className="mono">
            {timing(position)} / {timing(end)}
          </span>
          <button
            type="button"
            title={muted ? 'Unmute film' : 'Mute film'}
            aria-label={muted ? 'Unmute film' : 'Mute film'}
            onClick={() => mute(!muted)}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button
            type="button"
            title="English captions"
            aria-label="English captions"
            aria-pressed={captions}
            onClick={() => {
              const track = player.current?.textTracks[0]
              if (track) {
                track.mode = captions ? 'disabled' : 'showing'
                setCaptions(!captions)
              }
            }}
          >
            <Captions size={19} />
          </button>
          {document.fullscreenEnabled && (
            <button
              type="button"
              title="Fullscreen"
              aria-label="Toggle fullscreen"
              onClick={() => {
                const action = document.fullscreenElement
                  ? document.exitFullscreen()
                  : view.current?.requestFullscreen()
                void action?.catch(() => {})
              }}
            >
              <Maximize size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

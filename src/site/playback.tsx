import {
  memo,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from 'react'
import { flushSync } from 'react-dom'
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Headphones,
  LoaderCircle,
  Maximize,
  ChevronUp,
  Video,
  Captions,
} from 'lucide-react'
import { atTime, type Track } from '../core/cues'
import { timing } from './time'
import { bufferedThroughEnd, confirmSeek, queueSeek, recoverBufferedPlayback } from './buffering'

const Wave = memo(function Wave({ samples, bars }: { samples: number[]; bars: number }) {
  // Up to 240 bars per layer. One path keeps layout and seeking cheap on phones.
  const width = 2.25
  const path = Array.from({ length: bars }, (_, i) => {
    const start = Math.floor((i * samples.length) / bars)
    const end = Math.floor(((i + 1) * samples.length) / bars)
    const peak = Math.max(...samples.slice(start, end))
    const half = Math.max(0.01, (peak * 0.39 - width) / 2)
    return 'M' + (i * 4 + 1 + width / 2) + ' ' + (20 - half) + 'V' + (20 + half)
  }).join('')
  return (
    <svg
      viewBox={'0 0 ' + bars * 4 + ' 40'}
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      aria-hidden
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" />
    </svg>
  )
})

function Seek({
  samples,
  at,
  total,
  seek,
  segment,
}: {
  samples: number[]
  at: number
  total: number
  seek: (n: number) => void
  segment?: [number, number]
}) {
  const rail = useRef<HTMLDivElement>(null)
  const [bars, setBars] = useState(80)
  useEffect(() => {
    const r = rail.current
    if (!r) return
    const resize = new ResizeObserver(([e]) =>
      setBars(Math.max(20, Math.min(240, Math.round(e.contentRect.width / 4)))),
    )
    resize.observe(r)
    return () => resize.disconnect()
  }, [])
  const value = Math.min(at, total)
  return (
    <div ref={rail} className="seek">
      {segment && (
        <span
          className="source-segment"
          aria-hidden
          style={{
            left: (segment[0] / total) * 100 + '%',
            width: ((segment[1] - segment[0]) / total) * 100 + '%',
          }}
        />
      )}
      <Wave samples={samples} bars={bars} />
      <div
        className="elapsed"
        style={{ clipPath: 'inset(0 ' + (100 - (100 * value) / total) + '% 0 0)' }}
      >
        <Wave samples={samples} bars={bars} />
      </div>
      <input
        type="range"
        min={0}
        max={total}
        step={0.01}
        value={value}
        aria-label="Seek"
        aria-valuetext={value.toFixed(1) + ' of ' + total.toFixed(1) + ' seconds'}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            seek(value + (e.key === 'ArrowRight' ? 0.25 : -0.25))
          }
        }}
        onChange={(e) => seek(e.target.valueAsNumber)}
      />
    </div>
  )
}

type Audio = {
  source: string
  samples: number[]
  total: number
  segment?: [number, number]
  label?: string
}
export type PlaybackAssets = Audio & {
  title: string
  video?: () => string
  cover: string
  track: Track
}
type Mode = 'featured' | 'detail' | 'blind'
export type PlayHandle = {
  playFrom: (ms: number, options?: { scroll?: boolean }) => void
  pause: () => void
}
type Props = {
  mode: Mode
  assets: PlaybackAssets
  overlay?: (ended: boolean) => ReactNode
  dock?: boolean
  ref?: Ref<PlayHandle>
  startMs?: number
  onCueChange?: (index: number) => void
}

export function BlindAudio({ audio, ref }: { audio: Audio; ref?: Ref<PlayHandle> }) {
  return (
    <Playback
      mode="blind"
      ref={ref}

      assets={{ ...audio, title: '', cover: '', track: [] }}
    />
  )
}

export function Playback({ assets, mode, overlay, dock, ref, startMs = 0, onCueChange }: Props) {
  const featured = mode === 'featured'
  const blind = mode === 'blind'
  const [wavOnly, setWavOnly] = useState(blind)
  const initialSource = () => assets.video?.() ?? assets.source
  const [requested, setRequested] = useState(() => (startMs > 0 ? initialSource() : undefined))
  const [videoFailed, setVideoFailed] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [at, setAt] = useState(startMs / 1000)
  const deferredSeek = useRef<number | null>(startMs ? startMs / 1000 : null)
  const resumeOnSeek = useRef<HTMLMediaElement | null>(null)
  const [rate, setRate] = useState(1)
  const [muted, setMuted] = useState(false)
  const audibleVolume = useRef<number | null>(null)
  const [caption, setCaption] = useState(false)
  const mediaRef = useRef<HTMLMediaElement | null>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const [above, setAbove] = useState(false)
  const docked = dock && above
  const canExpand = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled)
  const { source, samples, total, title, cover, track } = assets
  const url = wavOnly ? source : requested
  const label = playing ? 'Pause' : pending ? 'Cancel' : ended ? 'Replay' : 'Play'
  const PlayIcon = pending ? LoaderCircle : playing ? Pause : ended ? RotateCcw : Play
  const cue = mode === 'detail' ? atTime(track, at) : -1
  const current = playing || (at > 0 && !ended) ? cue : -1

  useEffect(() => onCueChange?.(current), [onCueChange, current])
  // WebKit can briefly clear muted when changing speed. Keep the gain at
  // zero through that transition and restore the previous volume on unmute.
  useLayoutEffect(() => {
    const node = mediaRef.current
    if (!node) return
    node.defaultMuted = muted
    node.muted = muted
    if (!muted && audibleVolume.current === null) return
    const previous = audibleVolume.current ?? node.volume
    audibleVolume.current = muted ? previous : null
    try {
      node.volume = muted ? 0 : previous
    } catch {
      // Some mobile browsers leave volume control to the device.
    }
  }, [muted, requested, wavOnly])

  // Keep the original media element, clock and controls while reading answers.
  useEffect(() => {
    if (!dock || !wrapper.current || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => {
      setAbove(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0)
    })
    observer.observe(wrapper.current)
    return () => observer.disconnect()
  }, [dock])
  const failed = () => {
    resumeOnSeek.current = null
    setPending(false)
    setPlaying(false)
    if (!wavOnly) {
      setVideoFailed(true)
      setWavOnly(true)
      deferredSeek.current = ended ? null : at
      if (ended) setAt(0)
      setEnded(false)
    } else setError('Audio could not be loaded.')
  }

  // A detached audio element can continue playing after a route change.
  useEffect(() => {
    const node = mediaRef.current
    const cleanup = node ? recoverBufferedPlayback(node) : undefined
    return () => {
      cleanup?.()
      node?.pause()
    }
  }, [wavOnly])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    const sample = () => {
      const node = mediaRef.current
      if (node && deferredSeek.current === null) {
        // A transient zero on startup would flash the first caption over
        // the selected line. Explicit rewinds already update the slider.
        const time = node.currentTime
        if (time) setAt(time)
      }
      frame = requestAnimationFrame(sample)
    }
    frame = requestAnimationFrame(sample)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  // WebKit can fetch media even with preload="none". Attach the URL on
  // demand, synchronously so play() is still inside the mobile user gesture.
  function request(player: HTMLMediaElement) {
    if (!player.hasAttribute('src')) flushSync(() => setRequested(initialSource()))
  }

  function seek(t: number) {
    const player = mediaRef.current
    if (!player) return
    request(player)
    const clamped = Math.max(0, Math.min(total, t))
    // Safari can discard a position set before metadata loads. Chromium
    // can hang if several taps interrupt a paused seek. Keep the latest
    // position on a buffered clip. While loading, let a second tap
    // redirect the transfer immediately.
    const resuming = player.seeking && resumeOnSeek.current === player
    if (player.readyState === 0 || (resuming && bufferedThroughEnd(player))) {
      deferredSeek.current = clamped
    } else {
      deferredSeek.current = null
      player.currentTime = clamped
    }
    setAt(clamped)
    setEnded(clamped >= total)
  }

  function pause() {
    resumeOnSeek.current = null
    mediaRef.current?.pause()
    setPending(false)
  }

  useImperativeHandle(ref, () => ({
    pause,
    playFrom(ms, options) {
      seek(ms / 1000)
      void start()
      if (
        options?.scroll !== false &&
        !dock &&
        wrapper.current &&
        wrapper.current.getBoundingClientRect().bottom < 60
      ) {
        wrapper.current.scrollIntoView({ block: 'center' })
      }
    },
  }))

  function toggle() {
    const player = mediaRef.current
    if (!player) return
    if (!player.paused || resumeOnSeek.current === player) {
      pause()
      return
    }
    if (ended) seek(0)
    void start()
  }

  async function start() {
    const player = mediaRef.current
    if (!player) return
    request(player)
    setPending(true)
    // Resuming mid-seek can play the end of the previous word. Even on
    // first play, a WAV can leak its opening samples while loading in
    // Chromium or seeking in WebKit. Let the selected phrase settle.
    // Ordinary first plays stay inside the tap, including with preload off.
    const original = wavOnly && !blind
    const loadingPhrase =
      original &&
      (deferredSeek.current ?? 0) > 0 &&
      player.readyState === 0 &&
      player.networkState === player.NETWORK_LOADING
    const seeking = player.seeking && (original || player.played.length > 0)
    if (player.paused && (loadingPhrase || seeking)) {
      if (loadingPhrase) player.preload = 'auto'
      resumeOnSeek.current = player
      return
    }
    const resuming = resumeOnSeek.current === player
    resumeOnSeek.current = null
    player.defaultPlaybackRate = rate
    player.playbackRate = rate
    try {
      if (deferredSeek.current !== null && queueSeek(player, deferredSeek.current)) {
        deferredSeek.current = null
      }
      await player.play()
    } catch (e) {
      // If the browser needs a new gesture, leave the same Play button
      // and the selected frame available for another tap.
      if (resuming && e instanceof Error && e.name === 'NotAllowedError') return
      if (player === mediaRef.current && e instanceof Error && e.name !== 'AbortError') failed()
    } finally {
      if (player === mediaRef.current) setPending(false)
    }
  }

  function switchVersion() {
    pause()
    // Pause on the replaced element is asynchronous. Reset controls now.
    setPlaying(false)
    if (!requested) setRequested(initialSource())
    setWavOnly(!wavOnly)
    deferredSeek.current = ended ? null : at
    if (ended) setAt(0)
    setEnded(false)
    setError('')
  }

  function resume({ currentTarget }: SyntheticEvent<HTMLMediaElement>) {
    if (currentTarget !== mediaRef.current || currentTarget.seeking) return
    if (deferredSeek.current !== null) seek(deferredSeek.current)
    if (currentTarget === resumeOnSeek.current) void start()
  }

  function speed() {
    const value = rate === 1 ? 0.75 : rate === 0.75 ? 0.5 : 1
    setRate(value)
    if (mediaRef.current) mediaRef.current.playbackRate = value
  }

  const handlers = {
    ref: (node: HTMLMediaElement | null) => {
      mediaRef.current = node
    },
    preload: requested ? 'metadata' : 'none',
    src: requested ? url : undefined,
    onVolumeChange: ({ currentTarget }: SyntheticEvent<HTMLMediaElement>) => {
      if (currentTarget.defaultMuted && !currentTarget.muted) currentTarget.muted = true
    },
    onLoadedMetadata: ({ currentTarget }: SyntheticEvent<HTMLMediaElement>) => {
      if (currentTarget !== mediaRef.current) return
      if (deferredSeek.current !== null) {
        confirmSeek(currentTarget, deferredSeek.current)
        deferredSeek.current = null
      }
    },
    onSeeked: resume,
    onCanPlay: resume,
    // A failed video can still dispatch a queued "play" event during the
    // switch to WAV. Wait until the active resource actually starts.
    onPlaying: ({ currentTarget }: SyntheticEvent<HTMLMediaElement>) => {
      if (currentTarget !== mediaRef.current || currentTarget.error || currentTarget.paused) return
      setPlaying(true)
      setEnded(false)
      setPending(false)
    },
    onPause: ({ currentTarget }: SyntheticEvent<HTMLMediaElement>) => {
      if (currentTarget !== mediaRef.current || !currentTarget.paused) return
      setPlaying(false)
      setPending(false)
    },
    onEnded: ({ currentTarget }: SyntheticEvent<HTMLMediaElement>) => {
      if (currentTarget !== mediaRef.current) return
      setEnded(true)
      setPlaying(false)
      setAt(total)
    },
    onError: ({ currentTarget }: SyntheticEvent<HTMLMediaElement>) => {
      if (currentTarget === mediaRef.current) failed()
    },
  }
  return (
    <div
      className={
        'player ' +
        mode +
        (wavOnly ? ' wav' : '') +
        (playing ? ' playing' : '') +
        (docked ? ' docked' : '')
      }
      ref={wrapper}
      role="group"
      aria-label={assets.label ?? (blind ? 'Listening test' : title + ' player')}
    >
      {wavOnly ? (
        <audio {...handlers} />
      ) : (
        <video {...handlers} playsInline poster={cover} aria-label={title} />
      )}
      {wavOnly && !blind && <img className="fallback" src={cover} alt="" />}
      {!blind && (
        <button
          type="button"
          className="player-surface"
          title={label}
          aria-label={label + ' clip'}
          tabIndex={-1}
          onClick={toggle}
        />
      )}
      {overlay?.(ended)}
      {wavOnly && !blind && (
        <span className="audio-label">{videoFailed ? 'Audio fallback' : 'Original WAV'}</span>
      )}
      {caption && cue >= 0 && !blind && (
        <div className="subtitles" aria-hidden="true">
          <span>{track[cue][1]}</span>
        </div>
      )}
      {error ? (
        <div className="play-error" role="alert">
          {error}
          <button
            type="button"
            onClick={() => {
              setError('')
              deferredSeek.current = at || null
              mediaRef.current?.load()
              void start()
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="player-controls">
          <button type="button" className="play" aria-label={label} onClick={toggle} title={label}>
            <PlayIcon
              size={18}
              aria-hidden
              fill={ended || pending ? 'none' : 'currentColor'}
              className={pending ? 'spin' : ''}
            />
          </button>
          <Seek samples={samples} total={total} at={at} seek={seek} segment={assets.segment} />
          <span className="player-time mono">
            <span>{timing(ended ? Math.round(total) : at)} / </span>
            <span className="full-duration">{timing(Math.round(total))}</span>
            <span className="compact-time">
              {timing(ended || (!playing && at === 0) ? Math.round(total) : at)}
            </span>
          </span>
          {!featured && (
            <button
              className="speed"
              type="button"
              aria-label={'Speed ' + rate + '×. Change playback speed'}
              title="Playback speed"
              onClick={speed}
            >
              {rate}×
            </button>
          )}
          <button
            className="mute"
            type="button"
            aria-label={muted ? 'Unmute' : 'Mute'}
            title={muted ? 'Unmute' : 'Mute'}
            onClick={() => setMuted(!muted)}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          {docked && (
            <button
              type="button"
              className="back-to-player"
              aria-label="Back to clip"
              title="Back to clip"
              onClick={() => {
                wrapper.current?.scrollIntoView({ block: 'center' })
                wrapper.current
                  ?.querySelector<HTMLButtonElement>('.play')
                  ?.focus({ preventScroll: true })
              }}
            >
              <ChevronUp size={19} aria-hidden />
            </button>
          )}
          {!docked && mode === 'detail' && canExpand && !wavOnly && (
            <button
              type="button"
              className="expand"
              aria-label="Toggle fullscreen"
              title="Fullscreen"
              onClick={() => {
                const result = document.fullscreenElement
                  ? document.exitFullscreen()
                  : wrapper.current?.requestFullscreen()
                void result?.catch(() => {})
              }}
            >
              <Maximize size={16} />
            </button>
          )}
        </div>
      )}
      {mode === 'detail' && (
        <div className="media-switch">
          {!videoFailed && (
            <button
              type="button"
              onClick={switchVersion}
              title={wavOnly ? 'Play video' : 'Hear original WAV'}
            >
              {wavOnly ? <Video size={15} /> : <Headphones size={15} />} {wavOnly ? 'Video' : 'WAV'}
            </button>
          )}
          {track.length > 0 && (
            <button
              type="button"
              aria-label="Reference captions"
              aria-pressed={caption}
              title={caption ? 'Hide reference captions' : 'Show reference captions'}
              onClick={() => setCaption(!caption)}
            >
              <Captions size={18} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

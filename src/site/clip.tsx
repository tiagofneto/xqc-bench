import { replaceHash, useSingleColumn } from './navigation'
import { Fragment, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Check, Pin, Shuffle, AudioLines } from 'lucide-react'
import { type Clip, duration } from '../core/types'
import { errors, wer } from '../core/wer'
import { words } from '../core/normalize'
import { phraseKey } from '../core/search'
import { MatchedText } from './match'
import { percent } from '../core/report'
import { clipPosition } from '../core/cues'

import {
  index,
  models,
  modelLink,
  exchanges,
  sources,
  originalLink,
  tracks,
  wpm,
  timing,
} from './data'
import { CopyButton, Counter, External } from './shared'
import { Player, type PlayHandle } from './player'
import { ModelIcon } from './icons'
import { filterClips, getFilters, libraryLink } from './library'

import { Changes, CountLabel, Legend } from './difference'
import { Exchange } from './exchange'

function sourceTime(ms: number) {
  return timing(ms / 1000) + '.' + (ms % 1000).toString().padStart(3, '0')
}

function Listening({
  clip,
  params,
  children,
  player,
}: {
  clip: Clip
  params: URLSearchParams
  children?: ReactNode
  player: React.RefObject<PlayHandle | null>
}) {
  const [active, setActive] = useState(-1)
  const source = sources[clip.source]
  const start = clipPosition(clip, params.get('at'))
  const extra = exchanges[clip.id] ? (
    <Exchange key={clip.id} clip={clip} pause={() => player.current?.pause()} />
  ) : null
  function link(ms: number) {
    const query = new URLSearchParams(params)
    query.set('at', ms.toString())
    return '#/clips/' + clip.id + '?' + query.toString()
  }
  return (
    <>
      <Player ref={player} clip={clip} startMs={start} onCueChange={setActive} dock={!!children} />
      {clip.reference ? (
        <div className="reference">
          <div className="ref-heading">
            <h2>Reference transcript</h2>
            {extra ?? <span>{words(clip.reference).length} words</span>}
          </div>
          <p className="phrases">
            {tracks[clip.id].map(([ms, text], i) => (
              <Fragment key={ms}>
                {i > 0 && ' '}
                <a
                  href={link(ms)}
                  title={'Play from ' + (ms / 1000).toFixed(2) + 's'}
                  aria-label={'Play from ' + (ms / 1000).toFixed(2) + ' seconds. ' + text}
                  aria-current={active === i ? 'time' : undefined}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
                    event.preventDefault()
                    player.current?.playFrom(ms)
                  }}
                >
                  <MatchedText text={text} term={phraseKey(params.get('q') ?? '')} />
                </a>
              </Fragment>
            ))}
          </p>
          <div className="ref-meta">
            <span>AI-assisted reference</span>
            <span>
              <AudioLines size={13} aria-hidden />
              Tap text to play
            </span>
          </div>
        </div>
      ) : (
        <div className="reference disputed">
          <div className="ref-heading">
            <h2>Unscored clip</h2>
            {extra}
          </div>
          <p>{clip.note}</p>
        </div>
      )}
      <div className="original-source">
        <External href={originalLink(clip)}>Original video</External>
        <span title={source.title}>{source.channel}</span>
        <span className="mono">
          {sourceTime(clip.startMs)}–{sourceTime(clip.endMs)}
        </span>
      </div>
      {children}
    </>
  )
}

type Display = 'Text' | 'Word edits'
function Transcripts({
  clip,
  pinned,
  against,
  search,
  display,
  setDisplay,
}: {
  clip: Clip
  pinned: string | null
  against: string | null
  search?: { matches: string[]; phrase: string; clear: string }
  display: Display
  setDisplay: (value: Display) => void
}) {
  const edits = display === 'Word edits' && clip.reference !== null
  const lines = models
    .flatMap((model) => {
      const data = index.get(model.id)?.get(clip.id)
      return data ? [{ model, ...data }] : []
    })
    .sort((a, b) => {
      if (a.model.id === pinned || b.model.id === pinned)
        return Number(b.model.id === pinned) - Number(a.model.id === pinned)
      if (a.model.id === against || b.model.id === against)
        return Number(b.model.id === against) - Number(a.model.id === against)
      if (search) {
        const order =
          Number(search.matches.includes(b.model.id)) - Number(search.matches.includes(a.model.id))
        if (order) return order
      }
      return a.counts && b.counts ? errors(a.counts) - errors(b.counts) : 0
    })
  return (
    <section className="transcripts" aria-labelledby="transcripts-title">
      <div className="transcript-head">
        <h2 id="transcripts-title">Model transcripts</h2>
        {clip.reference && (
          <div className="tabs" role="group" aria-label="Transcript display">
            {(['Text', 'Word edits'] as const).map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={display === t}
                onClick={() => setDisplay(t)}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>
      {edits && (
        <div className="transcript-key">
          <span>Normalized words</span>
          <Legend />
        </div>
      )}
      {!clip.reference && <p className="unranked">No agreed reference. Shown without scores.</p>}
      {search && (
        <p className="transcript-search">
          <span>
            {search.matches.length} {search.matches.length === 1 ? 'match' : 'matches'} for “
            {search.phrase}”
          </span>
          <a href={search.clear}>Clear search</a>
        </p>
      )}
      <ul className="predictions">
        {lines.map(({ model, counts, prediction }) => {
          const text = prediction.text
          return (
            <li
              key={model.id}
              className={model.id === pinned || model.id === against ? 'pinned' : ''}
            >
              <div className="prediction-header">
                {(model.id === pinned || model.id === against) && (
                  <Pin className="pin" size={14} aria-label="Pinned model" />
                )}
                <a href={modelLink(model.id)}>
                  <ModelIcon model={model} size={19} />
                  {model.name}
                </a>
                {counts &&
                  (errors(counts) === 0 ? (
                    <span className="perfect">
                      <Check size={14} />
                      Exact
                    </span>
                  ) : (
                    <span className="edit-count number" title="Word error rate on this clip">
                      <CountLabel counts={counts} />
                      <span> · </span>
                      {percent(wer(counts))}
                    </span>
                  ))}
              </div>
              {edits && clip.reference ? (
                <p>
                  <Changes reference={clip.reference} text={text} />
                </p>
              ) : text.trim() ? (
                <p className="raw" dir="auto">
                  <MatchedText text={text} term={search ? phraseKey(search.phrase) : ''} />
                </p>
              ) : (
                <p className="blank">Empty transcript</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function Detail({ clip, params }: { clip: Clip; params: URLSearchParams }) {
  const player = useRef<PlayHandle>(null)
  const stacked = useSingleColumn()
  const filters = getFilters(params)
  const results = filterClips(filters)
  const match = results.find((result) => result.clip === clip)?.hit
  let playlist = results.map((item) => item.clip)
  if (!playlist.includes(clip)) playlist = [clip]
  const n = playlist.indexOf(clip)
  const pinned = params.get('model')
  const against = params.get('against')
  const [display, setDisplay] = useState<Display>(
    params.get('edits') === '1' ? 'Word edits' : 'Text',
  )
  function displayParams(mode: Display) {
    const next = new URLSearchParams(params)
    if (mode === 'Word edits') next.set('edits', '1')
    else next.delete('edits')
    return next
  }
  function show(mode: Display) {
    const next = displayParams(mode)
    setDisplay(mode)
    replaceHash('#/clips/' + clip.id + (next.size ? '?' + next : ''))
  }
  function relative(offset: number) {
    const value = playlist[(n + offset + playlist.length) % playlist.length]
    const [path, search] = libraryLink(filters, value).split('?')
    const next = new URLSearchParams(search)
    if (pinned) next.set('model', pinned)
    if (pinned && against) next.set('against', against)
    if (display === 'Word edits') next.set('edits', '1')
    return path + (next.size ? '?' + next : '')
  }
  function clearSearch() {
    const next = displayParams(display)
    next.delete('q')
    return '#/clips/' + clip.id + (next.size ? '?' + next : '')
  }
  const comparison = (
    <Transcripts
      clip={clip}
      pinned={pinned}
      against={against}
      search={
        match?.matches.length
          ? { matches: match.matches, phrase: filters.q, clear: clearSearch() }
          : undefined
      }
      display={display}
      setDisplay={show}
    />
  )
  return (
    <div className="wrap page detail">
      <div className="crumbs">
        <a className="text-button" href={libraryLink(filters)}>
          <ArrowLeft size={16} /> Clips
        </a>
        <div className="step-through">
          <CopyButton iconOnly />
          {playlist.length > 1 && (
            <>
              <button
                className="button square quiet"
                type="button"
                title="Random clip"
                aria-label="Random clip"
                onClick={() => {
                  location.hash = relative(1 + Math.floor(Math.random() * (playlist.length - 1)))
                }}
              >
                <Shuffle size={16} />
              </button>
              <span className="vertical" />
              <a
                aria-label="Previous clip"
                title="Previous clip"
                className="square"
                href={relative(-1)}
              >
                <ChevronLeft size={18} />
              </a>
              <Counter current={n + 1} total={playlist.length} />
              <a aria-label="Next clip" title="Next clip" className="square" href={relative(1)}>
                <ChevronRight size={18} />
              </a>
            </>
          )}
        </div>
      </div>
      <div className="detail-grid">
        <section className="clip-focus" aria-labelledby="clip-title">
          <div className="clip-title">
            <h1 id="clip-title">{clip.title}</h1>
            <p>
              {clip.category}
              <span>·</span>
              {duration(clip).toFixed(2)} seconds
              {clip.reference && (
                <>
                  <span>·</span>
                  <abbr title="Normalized reference words per minute">{wpm(clip)} wpm</abbr>
                </>
              )}
            </p>
          </div>
          <Listening player={player} clip={clip} params={displayParams(display)}>
            {stacked && comparison}
          </Listening>
        </section>
        {!stacked && comparison}
      </div>
    </div>
  )
}

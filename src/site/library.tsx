import { replaceHash } from './navigation'
import { useState } from 'react'
import { usePreview } from './preview'
import {
  ArrowDownWideNarrow,
  ChevronRight,
  Pause,
  Play,
  Search,
  Shuffle,
  X,
  ChartScatter,
} from 'lucide-react'
import { duration, type Clip } from '../core/types.ts'
import { errors, wer } from '../core/wer.ts'
import { clipSearch, phraseKey } from '../core/search'
import { MatchedText } from './match'
import { ModelIcon } from './icons'
import { categories, clips, eligible, index, media, models, unresolved, wpm } from './data'
import { Select } from './shared'

const views = [
  { id: 'all', name: 'All', count: clips.length },
  { id: 'scored', name: 'Scored', count: eligible.length },
  { id: 'unscored', name: 'Unscored', count: unresolved.length },
]
const orders = [
  { value: 'order', label: 'Clip order' },
  { value: 'speed', label: 'Fastest speech' },
  { value: 'errors', label: 'Highest error rate' },
  { value: 'length', label: 'Shortest first' },
]

type Filters = { q: string; view: string; sort: string; category: string }
const empty: Filters = { q: '', view: 'all', sort: 'order', category: 'all' }

export function getFilters(params: URLSearchParams): Filters {
  return {
    q: params.get('q')?.slice(0, 120) ?? '',
    view: views.find((v) => v.id === params.get('view'))?.id ?? 'all',
    sort: orders.find((s) => s.value === params.get('sort'))?.value ?? 'order',
    category: categories.find((c) => c === params.get('category')) ?? 'all',
  }
}

const items = clips.map((clip) => {
  const results = models.flatMap((model) => {
    const result = index.get(model.id)?.get(clip.id)
    return result ? [{ model, text: result.prediction.text, counts: result.counts }] : []
  })
  const counts = results.flatMap((e) => (e.counts ? [e.counts] : []))
  return {
    clip,
    search: clipSearch(
      clip,
      results.sort((a, b) => (a.counts && b.counts ? errors(a.counts) - errors(b.counts) : 0)),
    ),
    wpm: wpm(clip),
    exact: counts.filter((c) => !errors(c)).length,
    total: counts.length,
    mean: counts.length ? counts.reduce((sum, c) => sum + wer(c), 0) / counts.length : -1,
  }
})

export function filterClips(filters: Filters) {
  const { q, view, category, sort } = filters
  const query = phraseKey(q)
  const selected = items.flatMap((item) => {
    const { clip } = item
    if (view !== 'all' && (view === 'scored') !== (clip.reference !== null)) return []
    if (category !== 'all' && clip.category !== category) return []
    const hit = item.search(query)
    return !query || hit ? [{ ...item, hit }] : []
  })
  if (sort === 'speed') selected.sort((a, b) => (b.wpm ?? 0) - (a.wpm ?? 0))
  if (sort === 'length') selected.sort((a, b) => duration(a.clip) - duration(b.clip))
  if (sort === 'errors') selected.sort((a, b) => b.mean - a.mean)
  return selected
}

export function libraryLink(filters: Filters, clip?: Clip) {
  const params = new URLSearchParams()
  for (const key of Object.keys(empty) as (keyof Filters)[])
    if (filters[key] !== empty[key]) params.set(key, filters[key])
  return '#/clips' + (clip ? '/' + clip.id : '') + (params.size ? '?' + params : '')
}

function Preview({ clip, preview }: { clip: Clip; preview: ReturnType<typeof usePreview> }) {
  const current = preview.active === clip
  const PlayPause = current ? Pause : Play
  return (
    <button
      type="button"
      className="preview"
      onClick={() => preview.toggle(clip)}
      aria-label={(current ? 'Pause ' : 'Play ') + clip.title}
    >
      <img src={media('thumbs', clip)} width={66} height={66} loading="lazy" alt="" />
      <span className="play-overlay">
        <PlayPause size={15} strokeWidth={2} fill="currentColor" />
      </span>
      {current && <span className="progress" style={{ width: 100 * preview.progress + '%' }} />}
    </button>
  )
}

export function Library({ params }: { params: URLSearchParams }) {
  const [filters, setFilters] = useState(() => getFilters(params))
  const preview = usePreview()
  const results = filterClips(filters)
  const term = phraseKey(filters.q)
  const excerpts = results.some((item) => item.hit?.excerpt)
  function apply(next: Partial<Filters>) {
    const value = { ...filters, ...next }
    preview.stop()
    setFilters(value)
    replaceHash(libraryLink(value))
  }
  return (
    <div className="wrap page library">
      <div className="page-heading">
        <div>
          <h1>Clips</h1>
          <p>Play a clip or compare transcripts.</p>
        </div>
        <div className="actions library-actions">
          <a className="button outline" href="#/speed">
            <ChartScatter size={16} aria-hidden /> Speed vs. errors
          </a>
          <button
            type="button"
            aria-label="Random clip"
            title="Random clip"
            className="button outline random"
            disabled={!results.length}
            onClick={() => {
              location.hash = libraryLink(
                filters,
                results[Math.floor(Math.random() * results.length)].clip,
              )
            }}
          >
            <Shuffle size={16} /> <span>Random clip</span>
          </button>
        </div>
      </div>
      <div className="library-tools">
        <div className="tabs" role="group" aria-label="Scoring status">
          {views.map((v) => (
            <button
              type="button"
              key={v.id}
              aria-pressed={filters.view === v.id}
              onClick={() => apply({ view: v.id })}
            >
              {v.name} <span>{v.count}</span>
            </button>
          ))}
        </div>
        <div className="library-filters">
          <label className="searchbox">
            <Search size={16} aria-hidden />
            <input
              type="search"
              aria-label="Search clips"
              placeholder="Search clips or phrases"
              value={filters.q}
              maxLength={120}
              onChange={(e) => apply({ q: e.target.value })}
            />
            {filters.q && (
              <button type="button" aria-label="Clear search" onClick={() => apply({ q: '' })}>
                <X size={15} />
              </button>
            )}
          </label>
          <Select
            value={filters.category}
            label="Category"
            onChange={(category) => apply({ category })}
            options={[{ value: 'all', label: 'All categories' }, ...categories]}
          />
          <Select
            value={filters.sort}
            label="Sort clips"
            onChange={(sort) => apply({ sort })}
            icon={<ArrowDownWideNarrow size={16} />}
            options={orders}
          />
        </div>
      </div>
      <div className="library-note">
        <span role="status">
          {results.length} {results.length === 1 ? 'clip' : 'clips'}
        </span>
        <span className="stat-note">
          {!results.some((item) => item.clip.reference)
            ? 'No agreed reference'
            : filters.sort === 'errors'
              ? 'Mean word error rate'
              : filters.sort === 'speed'
                ? 'Words per minute'
                : 'Exact matches'}
        </span>
      </div>
      {preview.error && <p role="alert">{preview.error}</p>}
      {results.length === 0 ? (
        <div className="empty">
          <h2>No clips found</h2>
          <p>Try a different phrase or category.</p>
          <button type="button" className="button outline" onClick={() => apply(empty)}>
            Clear filters
          </button>
        </div>
      ) : (
        <ul className={'library-list' + (excerpts ? ' with-excerpts' : '')}>
          {results.map((item) => {
            const { clip } = item
            const line = item.hit?.excerpt
            const current = preview.active === clip
            return (
              <li key={clip.id} className={current ? 'current' : ''}>
                <Preview clip={clip} preview={preview} />
                <a href={libraryLink(filters, clip)} className="library-entry">
                  <div className="entry-copy">
                    <strong>
                      <MatchedText text={clip.title} term={term} />
                    </strong>
                    <span>
                      {clip.category}
                      <span aria-hidden> · </span>
                      {duration(clip).toFixed(2)}s
                    </span>
                  </div>
                  <span className="entry-stat number">
                    {clip.reference ? (
                      filters.sort === 'errors' ? (
                        <>
                          {(item.mean * 100).toFixed(1)}% <span>WER</span>
                        </>
                      ) : filters.sort === 'speed' ? (
                        <>
                          {item.wpm} <span>wpm</span>
                        </>
                      ) : (
                        <>
                          {item.exact}/{item.total} <span>exact</span>
                        </>
                      )
                    ) : (
                      <span>Unscored</span>
                    )}
                  </span>
                  <ChevronRight size={16} aria-hidden />
                  {line && (
                    <span className="entry-excerpt">
                      <span className="excerpt-name">
                        {line.model && <ModelIcon model={line.model} size={14} />}
                        {line.model?.name ?? 'Reference'}
                      </span>
                      <span dir="auto">
                        <MatchedText text={line.text} term={term} compact />
                      </span>
                    </span>
                  )}
                </a>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

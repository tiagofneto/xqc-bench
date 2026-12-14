import { replaceHash } from './navigation'
import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Info,
  SlidersHorizontal,
} from 'lucide-react'
import { percent } from '../core/report.ts'
import { leaderboard, scored, type Row } from '../core/summary.ts'
import { errors } from '../core/wer.ts'
import {
  features,
  standings,
  clips,
  models,
  index,
  clipLink,
  modelLink,
  scoreOptions,
  scoreFilter,
  overview,
  selectedAudio,
  custom,
} from './data'
import { ModelIcon } from './icons'
import { Player } from './player'
import { Film } from './film'
import { Select } from './shared'

export function Feature() {
  const [i, setI] = useState(0)
  const clip = features[i]
  return (
    <section aria-label="Featured clips" aria-roledescription="carousel" className="feature">
      <Player
        clip={clip}
        mode="featured"
        overlay={(ended) => (
          <div className="feature-meta">
            <a
              href={clipLink(clip)}
              className={'glass' + (ended ? ' compare' : '')}
              aria-live="polite"
              aria-atomic="true"
              title={'Compare transcripts for ' + clip.title}
            >
              {ended ? 'Compare transcripts' : clip.title} <ArrowUpRight size={14} aria-hidden />
            </a>
            <div className="feature-nav glass">
              <button
                type="button"
                aria-label="Previous featured clip"
                onClick={() => setI((i + features.length - 1) % features.length)}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                aria-label="Next featured clip"
                onClick={() => setI((i + 1) % features.length)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        )}
      />
    </section>
  )
}

function Hero() {
  const complete = models.filter((m) => index.get(m.id)?.size === clips.length)
  return (
    <section className="hero">
      <div className="intro">
        <h1>
          How well can AI
          <br />
          understand <em>xQc</em>?
        </h1>
        <p>
          We ran {clips.length} stream clips through {complete.length} speech-to-text models.
          Compare what each one heard.
        </p>
        <div className="hero-actions">
          <a className="button primary" href="#/clips">
            Explore clips <ArrowRight size={17} />
          </a>
          {overview ? (
            <Film captions={overview} />
          ) : (
            <a className="button outline" href="#/methodology">
              How it works
            </a>
          )}
        </div>
      </div>
      <Feature />
    </section>
  )
}

const sortKeys = ['rate', 'exact', 'errors', 'model'] as const
type SortKey = (typeof sortKeys)[number]
const value = (row: Row, key: SortKey) =>
  key === 'exact' ? row.exact : key === 'errors' ? errors(row.counts) : (row.rate ?? Infinity)
const defaultDirection = (k: SortKey) => (k === 'exact' ? 'desc' : 'asc')
export function Ranking({ params }: { params: URLSearchParams }) {
  const [filter, setFilter] = useState(() => scoreFilter(params))
  const [sort, setSort] = useState<SortKey>(
    () => sortKeys.find((key) => key === params.get('sort')) ?? 'rate',
  )
  const [direction, setDirection] = useState<'asc' | 'desc'>(() =>
    params.get('dir') === 'asc'
      ? 'asc'
      : params.get('dir') === 'desc'
        ? 'desc'
        : defaultDirection(sort),
  )
  function update(f: string, key: SortKey, order: 'asc' | 'desc') {
    setFilter(f)
    setSort(key)
    setDirection(order)
    const query = new URLSearchParams()
    if (f !== 'all') query.set('set', f)
    if (key !== 'rate') query.set('sort', key)
    if (order !== defaultDirection(key)) query.set('dir', order)
    replaceHash('#/' + (query.size ? '?' + query : ''))
  }
  const inputs = useMemo(() => selectedAudio(filter), [filter])
  const selection = inputs.filter(scored)
  const rows = useMemo(
    () => (inputs === clips ? standings : leaderboard(models, index, inputs)),
    [inputs],
  )
  const display = rows.slice().sort((a, b) => {
    if (a.rank === null || b.rank === null) return Number(a.rank === null) - Number(b.rank === null)
    const diff =
      sort === 'model' ? a.model.name.localeCompare(b.model.name) : value(a, sort) - value(b, sort)
    return (direction === 'asc' ? 1 : -1) * diff
  })
  const max = Math.max(0.01, ...rows.map((r) => r.rate ?? 0))
  function header(key: SortKey, title: string, cls?: string) {
    const active = sort === key
    const Direction = direction === 'asc' ? ArrowUp : ArrowDown
    return (
      <th
        scope="col"
        className={cls}
        aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          className={active ? 'sorted' : ''}
          onClick={() => {
            update(
              filter,
              key,
              active ? (direction === 'asc' ? 'desc' : 'asc') : defaultDirection(key),
            )
          }}
        >
          {title}
          {active && <Direction size={14} aria-hidden />}
        </button>
      </th>
    )
  }
  return (
    <section className="leaderboard" aria-labelledby="leaderboard-title">
      <div className="section-title">
        <div>
          <h2 id="leaderboard-title">Leaderboard</h2>
          <p id="outcome-note">
            {filter === 'all' ? (
              <>
                Lower error rates are better.{' '}
                <span>
                  {selection.length} scored,{' '}
                  <a href="#/clips?view=unscored" title="These clips have no agreed transcript">
                    {clips.length - selection.length} unscored
                  </a>
                  .
                </span>
              </>
            ) : (
              <>Word error rate across {selection.length} clips. Lower is better.</>
            )}
          </p>
        </div>
        <div className="actions">
          <Select
            label="Scored clips"
            value={filter}
            onChange={(f) => update(f, sort, direction)}
            icon={<SlidersHorizontal size={15} aria-hidden />}
            options={scoreOptions}
          />
        </div>
      </div>
      <div className="score-table">
        <table aria-describedby="outcome-note" aria-label="Model rankings">
          <thead>
            <tr>
              <th className="rank-col" scope="col" aria-label="Rank">
                #
              </th>
              {header('model', 'Model', 'model-col')}
              {header('rate', 'Word error rate', 'rate-col')}
              {header('exact', 'Exact clips', 'exact-col')}
              {header('errors', 'Word errors', 'edits-col')}
              <th className="arrow-col" aria-label="View model" />
            </tr>
          </thead>
          <tbody>
            {display.map((row) => {
              const { model, rank, rate } = row
              const path = modelLink(model.id) + (filter !== 'all' ? '?set=' + filter : '')
              return (
                <tr
                  key={model.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('a') || window.getSelection()?.toString())
                      return
                    if (e.ctrlKey || e.metaKey) window.open(path, '_blank', 'noopener')
                    else window.location.hash = path
                  }}
                >
                  <td className="rank-col number">{rank ?? '–'}</td>
                  <th className="model-col" scope="row">
                    <a className="model-key" href={path}>
                      <ModelIcon model={model} />
                      <span>{model.name}</span>
                      <span className="maker">{model.author}</span>
                    </a>
                  </th>
                  <td className="rate-col">
                    {rate === null ? (
                      <span className="subtle">
                        {row.coverage}/{selection.length} done
                      </span>
                    ) : (
                      <div className="score">
                        <span className="number">{percent(rate, 2)}</span>
                        <div className="bar" aria-hidden>
                          <span style={{ width: (100 * rate) / max + '%' }} />
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="exact-col number">
                    {rank !== null ? (
                      <>
                        {row.exact}
                        <span> / {selection.length}</span>
                      </>
                    ) : (
                      '–'
                    )}
                  </td>
                  <td className="edits-col number">{rank !== null ? errors(row.counts) : '–'}</td>
                  <td className="arrow-col">
                    <ChevronRight size={16} aria-hidden />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="ranking-note">
        <Info size={15} aria-hidden />
        <p>
          {custom ? 'Includes local results. ' : ''}
          References are AI-assisted and provisional.{' '}
          {filter === 'all' && 'We left out clips with no agreed transcript. '}
          {filter === 'agreement' && 'All initial blind readings matched with high confidence. '}
          <a href="#/methodology">How scoring works</a>
        </p>
      </div>
    </section>
  )
}

export default function Home({ params }: { params: URLSearchParams }) {
  return (
    <div className="wrap home">
      <Hero />
      <Ranking params={params} />
    </div>
  )
}

import { replaceHash } from './navigation'
import { useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { compare } from '../core/compare'
import { leaderboard, wordCount } from '../core/summary'
import { errors } from '../core/wer'
import { percent } from '../core/report'
import type { Model as System } from '../core/types'
import {
  clipLink,
  index,
  media,
  modelLink,
  modelPage,
  models,
  protocol,
  scoreOptions,
  scoreFilter,
  subset,
} from './data'
import { ModelIcon } from './icons'
import { External, CopyButton, Select } from './shared'

const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n * 100).toFixed(2)

export default function ModelView({ model, params }: { model: System; params: URLSearchParams }) {
  const [filter, setFilter] = useState(() => scoreFilter(params))
  const [opponent, setOpponent] = useState(params.get('against') ?? '')
  const [sort, setSort] = useState(
    () => ['order', 'gap'].find((s) => s === params.get('order')) ?? 'errors',
  )
  const selection = useMemo(() => subset(filter), [filter])
  const rows = useMemo(() => leaderboard(models, index, selection), [selection])
  const row = rows.find((r) => r.model.id === model.id)!
  const others = rows.filter((r) => r !== row)
  const other = others.find((r) => r.model.id === opponent) ?? others[0]
  const comp = useMemo(
    () => compare(row, other, selection, protocol.resampling),
    [row, other, selection],
  )
  const { wins, ties, losses, pairs, firstInterval, gapInterval, rateGap } = comp
  const sorted = pairs.slice()
  if (sort === 'errors') sorted.sort((x, y) => (y.a ?? -1) - (x.a ?? -1))
  if (sort === 'gap') sorted.sort((x, y) => Math.abs(y.gap ?? 0) - Math.abs(x.gap ?? 0))
  function update(set: string, against: string, order = sort) {
    setFilter(set)
    setOpponent(against)
    setSort(order)
    const params = new URLSearchParams()
    if (set !== 'all') params.set('set', set)
    params.set('against', against)
    if (order !== 'errors') params.set('order', order)
    replaceHash(modelLink(model.id) + '?' + params)
  }
  const { counts } = row
  return (
    <div className="wrap page model-page">
      <div className="crumbs">
        <a
          className="text-button"
          href={filter === 'all' ? '#/' : '#/?set=' + encodeURIComponent(filter)}
        >
          <ArrowLeft size={16} />
          Leaderboard
        </a>
        <div className="step-through">
          <CopyButton iconOnly />
          <span className="vertical" />
          <External href={modelPage(model.id)}>OpenRouter</External>
        </div>
      </div>
      <div className="model-head">
        <div className="identity">
          <ModelIcon model={model} size={46} />
          <div>
            <h1>{model.name}</h1>
            <p>
              {model.author}
              {row.rank !== null
                ? ' · Rank ' + row.rank + ' of ' + rows.filter((r) => r.rank !== null).length
                : ' · Incomplete run'}
            </p>
          </div>
        </div>
        <Select
          label="Scored clips"
          value={filter}
          options={scoreOptions}
          onChange={(value) => update(value, other.model.id)}
          icon={<SlidersHorizontal size={15} />}
        />
      </div>
      <dl className="model-stats number">
        <div>
          <dt>Word error rate</dt>
          <dd>{row.rate === null ? '–' : percent(row.rate, 2)}</dd>
          {firstInterval && (
            <dd>
              <span className="long">95% range</span>
              <abbr className="short" title="95% confidence interval">
                95% CI
              </abbr>{' '}
              {percent(firstInterval[0])}–{percent(firstInterval[1])}
            </dd>
          )}
        </div>
        <div>
          <dt>Exact clips</dt>
          <dd>
            {row.exact}
            <span> / {row.coverage}</span>
          </dd>
          <dd>
            {row.coverage} of {selection.length} completed
          </dd>
        </div>
        <div>
          <dt>Word errors</dt>
          <dd>{errors(counts)}</dd>
          <dd>{counts.referenceWords} reference words</dd>
        </div>
        <div>
          <dt>
            <span className="long">Replaced · Missing · Extra</span>
            <abbr className="short" title="Substitutions, deletions, insertions">
              Sub · Del · Ins
            </abbr>
          </dt>
          <dd className="edit-total">
            {counts.substitutions}
            <span> / </span>
            {counts.deletions}
            <span> / </span>
            {counts.insertions}
          </dd>
          <dd>
            <a href="#/methodology">How scoring works</a>
          </dd>
        </div>
      </dl>
      <section className="comparison">
        <div className="compare-choose">
          <h2>Head to head</h2>
          <div className="actions">
            <span>Compare with</span>
            <Select
              label="Compare with"
              value={other.model.id}
              options={others.map((r) => ({ value: r.model.id, label: r.model.name }))}
              onChange={(id) => update(filter, id)}
            />
          </div>
        </div>
        <div className="comparison-bars">
          <div className="compare-legend">
            <span>
              <ModelIcon model={model} size={18} />
              {model.name}
              <strong>{wins}</strong>
            </span>
            <span className="tied">
              Tied <strong>{ties}</strong>
            </span>
            <span>
              <strong>{losses}</strong>
              {other.model.name}
              <ModelIcon model={other.model} size={18} />
            </span>
          </div>
          {wins + ties + losses > 0 && (
            <div className="compared-bar" aria-hidden>
              {[wins, ties, losses].map((n, i) => (
                <span key={i} style={{ flex: n, display: n ? 'block' : 'none' }} />
              ))}
            </div>
          )}
          <p>
            Clips with fewer word errors for each model, out of {wins + ties + losses} completed
            pairs.
          </p>
          {gapInterval && rateGap !== null && (
            <p className="comparison-note">
              On {wordCount(selection)} words, {model.name} had{' '}
              {rateGap === 0
                ? 'the same overall error rate as'
                : 'an overall error rate ' +
                  Math.abs(rateGap * 100).toFixed(2) +
                  ' percentage points ' +
                  (rateGap > 0 ? 'higher' : 'lower') +
                  ' than'}{' '}
              {other.model.name}. The 95% paired range for the difference is{' '}
              {signed(gapInterval[0])} to {signed(gapInterval[1])} points.
              {gapInterval[0] <= 0 && gapInterval[1] >= 0 ? ' This range includes a tie.' : ''}
            </p>
          )}
        </div>
        <div className="compare-tools">
          <h3>Word error rate by clip</h3>
          <Select
            label="Clip order"
            value={sort}
            onChange={(order) => update(filter, other.model.id, order)}
            options={[
              { label: 'Highest WER', value: 'errors' },
              { label: 'Largest edit gap', value: 'gap' },
              { label: 'Clip order', value: 'order' },
            ]}
          />
        </div>
        <div className="pair-grid pair-head">
          <span>Clip</span>
          <span>{model.name}</span>
          <span>{other.model.name}</span>
        </div>
        <ul className="paired">
          {sorted.map(({ clip, a, b, gap }) => (
            <li key={clip.id}>
              <a
                className="pair-grid"
                href={clipLink(clip, model.id) + '&against=' + encodeURIComponent(other.model.id)}
              >
                <span className="pair-title">
                  <img width={44} height={44} loading="lazy" src={media('thumbs', clip)} alt="" />
                  {clip.title}
                </span>
                <span className={'number ' + (gap !== null && gap < 0 ? 'lower' : '')}>
                  {a === null ? '–' : percent(a)}
                </span>
                <span className={'number ' + (gap !== null && gap > 0 ? 'lower' : '')}>
                  {b === null ? '–' : percent(b)}
                </span>
                <ChevronRight size={16} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

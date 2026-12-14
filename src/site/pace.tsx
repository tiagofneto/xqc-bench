import { replaceHash } from './navigation'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, MoveRight, MousePointer2 } from 'lucide-react'
import { completeSystems, observations, halves, type Point } from '../core/pace'
import { duration } from '../core/types'
import { percent } from '../core/report'
import { eligible, models, index, clipLink } from './data'
import { CopyButton, Select } from './shared'
import { Player } from './player'
import { Changes } from './difference'
import './pace.css'

const panel = completeSystems(models, index, eligible)
const options = [
  { value: 'all', label: 'All ' + panel.length + ' models' },
  ...panel
    .map((m) => ({ value: m.id, label: m.name }))
    .sort((a, b) => a.label.localeCompare(b.label)),
]

// Keep the tooltip in the nearest open space. Several models have dozens
// of recordings on the baseline, so a fixed offset can hide whole clusters.
function placeLabel(
  label: HTMLElement,
  line: SVGLineElement,
  points: Point[],
  mark: Point,
  maxX: number,
  maxY: number,
) {
  const { clientWidth: width, clientHeight: height } = label.parentElement!
  const w = label.offsetWidth,
    h = label.offsetHeight
  const dots = points.map((p) => ({ x: (p.speed / maxX) * width, y: (1 - p.rate / maxY) * height }))
  const dot = dots[points.indexOf(mark)]
  const x = Math.max(0, Math.min(width - w, dot.x - w / 2))
  const above = dot.y - h - 20
  let best = Infinity
  let left = x,
    top = above
  function tryPosition(l: number, t: number) {
    if (t < -6 || t > height - h + 2) return
    const dx = Math.abs(l + w / 2 - dot.x),
      dy = Math.abs(t + h / 2 - dot.y)
    if (dx < w / 2 + 17 && dy < h / 2 + 17) return
    const distance = dx * dx + dy * dy + (t > dot.y ? 100 : 0)
    if (distance >= best) return
    const blocked = dots.filter(
      (p) => p.x > l - 11 && p.x < l + w + 11 && p.y > t - 11 && p.y < t + h + 11,
    ).length
    const score = blocked * 1e6 + distance
    if (score < best) {
      best = score
      left = l
      top = t
    }
  }
  tryPosition(x, above)
  tryPosition(x, dot.y + 20)
  if (best >= 1e6 || above < -6 || Math.abs(x + w / 2 - dot.x) > 18) {
    for (let i = 0; i <= (width - w) / 8 + 1; i++) {
      for (let j = -4; j <= height - h + 2; j += 8) tryPosition(Math.min(width - w, i * 8), j)
    }
  }
  label.style.left = left + 'px'
  label.style.top = top + 'px'
  line.setAttribute('x1', String(dot.x))
  line.setAttribute('y1', String(dot.y))
  line.setAttribute('x2', String(Math.max(left + 12, Math.min(dot.x, left + w - 12))))
  line.setAttribute('y2', String(Math.max(top + 10, Math.min(dot.y, top + h - 10))))
}

function Chart({
  points,
  selected,
  choose,
}: {
  points: Point[]
  selected: Point
  choose: (id: string) => void
}) {
  const [hover, setHover] = useState<string>()
  useLayoutEffect(() => setHover(undefined), [selected])
  const maxY = Math.max(0.5, Math.ceil(2 * Math.max(...points.map((p) => p.rate))) / 2)
  const maxX = Math.ceil(Math.max(...points.map((p) => p.speed)) / 100) * 100
  const mark = points.find((p) => p.clip.id === hover) ?? selected
  const left = (p: Point) => (100 * p.speed) / maxX + '%'
  const bottom = (p: Point) => (100 * p.rate) / maxY + '%'
  const label = useRef<HTMLSpanElement>(null)
  const line = useRef<SVGLineElement>(null)
  useLayoutEffect(() => {
    const el = label.current!
    const connector = line.current!
    const layout = () => placeLabel(el, connector, points, mark, maxX, maxY)
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(el)
    observer.observe(el.parentElement!)
    return () => observer.disconnect()
  }, [points, mark, maxX, maxY])
  return (
    <div className="scatter">
      <div className="plot" role="radiogroup" aria-label="Clips from slowest to fastest">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="plot-line" aria-hidden style={{ bottom: 20 * i + '%' }}>
            <span>{percent((maxY * i) / 5, 0)}</span>
          </span>
        ))}
        {Array.from({ length: 1 + maxX / 100 }, (_, i) => (
          <span key={i} className="x-tick" aria-hidden style={{ left: (10000 * i) / maxX + '%' }}>
            {i * 100}
          </span>
        ))}
        <div className="guide" aria-hidden style={{ left: left(mark), height: bottom(mark) }} />
        <svg className="connector" width="100%" height="100%" aria-hidden>
          <line ref={line} />
        </svg>
        {points.map((p) => (
          <input
            key={p.clip.id}
            type="radio"
            name="pace-point"
            className="dot-input"
            aria-label={
              p.clip.title +
              ', ' +
              Math.round(p.speed) +
              ' words per minute, ' +
              percent(p.rate, 2) +
              ' word error rate'
            }
            value={p.clip.id}
            checked={selected === p}
            style={{ left: left(p), bottom: bottom(p) }}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse') setHover(p.clip.id)
            }}
            onPointerLeave={() => setHover(undefined)}
            onChange={() => {
              setHover(undefined)
              choose(p.clip.id)
            }}
          />
        ))}
        <span className="plot-label" ref={label} aria-hidden>
          <strong>{mark.clip.title}</strong>
          <span className="number">
            {Math.round(mark.speed)} wpm · {percent(mark.rate, 2)}
          </span>
        </span>
      </div>
      <div className="x-label" aria-hidden>
        Words per minute <MoveRight size={14} />
      </div>
    </div>
  )
}

export default function Pace({ params }: { params: URLSearchParams }) {
  const [id, setId] = useState(() => panel.find((m) => m.id === params.get('model'))?.id ?? 'all')
  const [focus, setFocus] = useState(params.get('clip'))
  const model = panel.find((m) => m.id === id)
  const points = useMemo(() => observations(model ? [model] : panel, index, eligible), [model])
  const [slower, faster] = halves(points)
  const fastest = points.at(-1)!
  const hardest = points.reduce((best, p) => (p.rate > best.rate ? p : best))
  const selected = points.find((p) => p.clip.id === focus) ?? fastest
  const { clip } = selected
  const prediction = model ? index.get(model.id)!.get(clip.id)!.prediction : undefined
  const exact = selected.exact === 1
  function update(cid: string, system = id) {
    const query = new URLSearchParams()
    if (system !== 'all') query.set('model', system)
    query.set('clip', cid)
    setId(system)
    setFocus(cid)
    replaceHash('#/speed?' + query)
  }
  return (
    <article className="wrap page pace">
      <div className="crumbs">
        <a className="text-button" href="#/clips">
          <ArrowLeft size={16} />
          Clips
        </a>
        <CopyButton iconOnly />
      </div>
      <h1>Are the fastest clips the hardest?</h1>
      <p className="pace-intro">
        Each dot is one scored clip. Choose a clip, then press play to hear it.
      </p>
      <div className="pace-grid">
        <section>
          <div className="pace-tools">
            <h2>Word error rate</h2>
            <div className="actions">
              <Select
                value={id}
                onChange={(v) => update(clip.id, v)}
                options={options}
                label="Chart model"
              />
            </div>
          </div>
          <Chart points={points} selected={selected} choose={update} />
          <div className="pace-shortcuts">
            <span>
              <MousePointer2 size={15} /> Try a clip
            </span>
            <button
              type="button"
              className="button outline"
              aria-pressed={selected === fastest}
              onClick={() => update(fastest.clip.id)}
            >
              Fastest
            </button>
            <button
              type="button"
              className="button outline"
              aria-pressed={selected === hardest}
              onClick={() => update(hardest.clip.id)}
            >
              Highest error rate
            </button>
          </div>
        </section>
        <section className="spotlight">
          <Select
            label="Recording"
            value={clip.id}
            onChange={(v) => update(v)}
            options={points.map((p) => ({ value: p.clip.id, label: p.clip.title }))}
          />
          <Player clip={clip} />
          <p className="pace-values number" role="status">
            <strong>
              {percent(selected.rate, 2)} {model ? 'WER' : 'mean WER'}
            </strong>
            <span>{Math.round(selected.speed)} wpm</span>
            <span>{duration(clip).toFixed(2)}s</span>
          </p>
          <h3 className="pace-subhead">AI-assisted reference</h3>
          <p className="pace-ref">{clip.reference}</p>
          {prediction && model && (
            <div className="pace-edits">
              <h3>
                {model.name} ·{' '}
                {exact
                  ? 'Exact match'
                  : selected.edits + (selected.edits === 1 ? ' error' : ' errors')}
              </h3>
              {!exact && (
                <p>
                  <Changes reference={clip.reference} text={prediction.text} />
                </p>
              )}
            </div>
          )}
          <div className="pace-open">
            {!model && (
              <span>
                {selected.exact} of {selected.systems} models exact
              </span>
            )}
            <a className="clip-link" href={clipLink(clip, model?.id)}>
              Compare transcripts <ArrowUpRight size={15} />
            </a>
          </div>
        </section>
      </div>
      <section className="pace-summary">
        <h2>Split by speaking speed</h2>
        <p>
          For {model ? model.name : 'the ' + panel.length + ' models together'}, we count every word
          error and divide by the number of reference words across those transcriptions. Long clips
          with more words contribute more to each rate.
        </p>
        <div className="pace-halves">
          {[slower, faster].map((half, i) => (
            <div key={i}>
              <div>
                <h3>
                  {i ? 'Faster' : 'Slower'} {half.clips} clips
                </h3>
                <span>
                  {Math.round(half.min)}–{Math.round(half.max)} wpm · {half.words} words
                </span>
              </div>
              <strong className="number">{percent(half.rate, 2)}</strong>
            </div>
          ))}
        </div>
        <p>
          We divide normalized reference words by clip length in minutes, including pauses. The
          clips also differ in vocabulary, background sound and length. This comparison can’t
          isolate the effect of speed.
        </p>

        {panel.length !== models.length && (
          <p>The chart includes only models that finished all {eligible.length} scored clips.</p>
        )}
      </section>
    </article>
  )
}

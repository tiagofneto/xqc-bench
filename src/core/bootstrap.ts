import { errors } from './wer.ts'
import { scored, type Row } from './summary.ts'
import type { Clip } from './types.ts'

// xorshift32 is specified here so results are stable across JS engines.
function sampler(seed: number) {
  let state = seed >>> 0
  if (!state) throw new RangeError('Use a nonzero seed.')
  return (length: number) => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return Math.floor(((state >>> 0) / 2 ** 32) * length)
  }
}

export function interval(draws: Float64Array): [number, number] {
  const sorted = draws.slice().sort()
  const percentile = (q: number) => {
    const position = q * (sorted.length - 1)
    const lower = Math.floor(position)
    const fraction = position - lower
    return sorted[lower] * (1 - fraction) + sorted[Math.ceil(position)] * fraction
  }
  return [percentile(0.025), percentile(0.975)]
}

// Sample entire events using the same draws for every model. Only well-defined
// for full coverage. Group and clip order are frozen by the manifest.
export function bootstrap(rows: Row[], clips: Clip[], config: { seed: number; draws: number }) {
  const { seed, draws } = config
  if (!Number.isSafeInteger(draws) || draws < 1) throw new RangeError('Invalid draw count.')
  const inputs = clips.filter(scored)
  const groups = [...new Set(inputs.map((c) => c.event))]
  const models = rows.filter((r) => r.rate !== null)
  const rates = new Map(models.map((r) => [r.model.id, new Float64Array(draws)]))
  if (!models.length) return rates
  const totals = models.map((row) => {
    const entries = new Map(row.entries.map((e) => [e.clip.id, e.counts]))
    const counts = groups.map(() => ({ edits: 0, words: 0 }))
    for (const clip of inputs) {
      const v = entries.get(clip.id)
      if (!v) throw new Error('Bootstrap sample has incomplete coverage.')
      const group = counts[groups.indexOf(clip.event)]
      group.edits += errors(v)
      group.words += v.referenceWords
    }
    return { counts, values: rates.get(row.model.id)! }
  })
  if (!groups.length) throw new Error('At least one scored clip is required.')
  const pick = sampler(seed)
  const chosen = new Uint32Array(groups.length)
  for (let i = 0; i < draws; i++) {
    for (let j = 0; j < chosen.length; j++) chosen[j] = pick(groups.length)
    for (const { counts, values } of totals) {
      let edits = 0
      let words = 0
      for (const group of chosen) {
        edits += counts[group].edits
        words += counts[group].words
      }
      values[i] = edits / words
    }
  }
  return rates
}

export function pairedInterval(first: Float64Array, second: Float64Array) {
  if (first.length !== second.length || !first.length)
    throw new Error('Mismatched bootstrap samples.')
  return interval(first.map((value, i) => value - second[i]))
}

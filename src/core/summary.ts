import { align, errors, sum, wer, type Counts } from './wer.ts'
import type { Clip, Model, Prediction, Snapshot } from './types.ts'
import { words } from './normalize.ts'

export type Entry = {
  clip: Clip
  prediction: Pick<Prediction, 'text' | 'cost'>
  counts: Counts | null
}

export type Row = {
  model: Model
  entries: Entry[]
  counts: Counts
  rate: number | null
  rank: number | null
  exact: number
  coverage: number
  cost: number | null
}

export function indexPredictions(snapshot: Snapshot, clips: Clip[]) {
  const inputs = new Map(clips.map((c) => [c.id, c]))
  const lookup = new Map(snapshot.models.map((m) => [m.id, new Map<string, Entry>()]))
  if (lookup.size !== snapshot.models.length) throw new Error('Duplicate model slug.')
  if (inputs.size !== clips.length) throw new Error('Duplicate clip ID.')
  for (const prediction of snapshot.predictions) {
    const row = lookup.get(prediction.model)
    const clip = inputs.get(prediction.clip)
    if (!clip || !row) throw new Error('Result references an unknown model or clip.')
    if (row.has(clip.id)) throw new Error(`Duplicate result for ${prediction.model} / ${clip.id}.`)
    if (clip.sha256 !== prediction.sha256) throw new Error(`Wrong input audio for ${clip.id}.`)
    if (typeof prediction.text !== 'string') throw new Error('Invalid transcript.')
    row.set(clip.id, {
      clip,
      prediction,
      counts: clip.reference === null ? null : align(clip.reference, prediction.text).counts,
    })
  }
  return lookup
}

export type Index = ReturnType<typeof indexPredictions>
export type ScoredClip = Clip & { reference: string }
export const scored = (c: Clip): c is ScoredClip => c.reference !== null
export const wordCount = (clips: Clip[]) =>
  clips.filter(scored).reduce((n, c) => n + words(c.reference).length, 0)
export const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// Missing results are never equivalent to a successfully returned empty string.
// Only rank models with complete coverage of the selected scored clips.
export function leaderboard(models: Model[], index: Index, clips: Clip[]): Row[] {
  const total = clips.filter(scored).length
  const rows: Row[] = models.map((model) => {
    const all = index.get(model.id)
    const entries = clips.map((c) => all?.get(c.id)).filter((e): e is Entry => e !== undefined)
    const scoredCounts = entries.flatMap((e) => (e.counts ? [e.counts] : []))
    const counts = sum(scoredCounts)
    const cost = entries.every((e) => e.prediction.cost !== null)
      ? entries.reduce((acc, e) => acc + (e.prediction.cost ?? 0), 0)
      : null
    return {
      model,
      entries,
      counts,
      rate: total && scoredCounts.length === total ? wer(counts) : null,
      rank: null,
      exact: scoredCounts.filter((c) => errors(c) === 0).length,
      coverage: scoredCounts.length,
      cost,
    }
  })
  rows.sort((a, b) => (a.rate ?? Infinity) - (b.rate ?? Infinity) || byId(a.model.id, b.model.id))
  for (const [i, row] of rows.entries()) {
    if (row.rate !== null) row.rank = row.rate === rows[i - 1]?.rate ? rows[i - 1].rank : i + 1
  }
  return rows
}

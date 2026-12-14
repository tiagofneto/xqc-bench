import { duration, type Clip, type Model } from './types.ts'
import { words } from './normalize.ts'
import { scored, type Index, type ScoredClip } from './summary.ts'
import { errors } from './wer.ts'

export const pace = (clip: ScoredClip) => (words(clip.reference).length * 60) / duration(clip)

export type Point = {
  clip: ScoredClip
  speed: number
  words: number
  edits: number
  exact: number
  rate: number
  systems: number
}

// All points in one view compare the very same systems. A model missing
// even one scored response would otherwise change the panel from dot to dot.
export function completeSystems(models: Model[], index: Index, clips: Clip[]) {
  const eligible = clips.filter(scored)
  return models.filter((m) => eligible.every((c) => index.get(m.id)?.get(c.id)?.counts))
}

export function observations(models: Model[], index: Index, clips: Clip[]): Point[] {
  const panel = completeSystems(models, index, clips)
  if (!panel.length) throw Error('At least one complete model is required.')
  return clips
    .filter(scored)
    .map((clip) => {
      const totals = panel.map((m) => errors(index.get(m.id)!.get(clip.id)!.counts!))
      const edits = totals.reduce((a, b) => a + b, 0)
      const n = words(clip.reference).length
      return {
        clip,
        speed: pace(clip),
        words: n,
        edits,
        exact: totals.filter((n) => !n).length,
        rate: edits / (n * panel.length),
        systems: panel.length,
      }
    })
    .sort((a, b) => a.speed - b.speed)
}

export function pooled(points: Point[]) {
  if (!points.length) throw Error('No points to summarize.')
  const words = points.reduce((sum, p) => sum + p.words, 0)
  const total = points.reduce((sum, p) => sum + p.words * p.systems, 0)
  const errors = points.reduce((sum, p) => sum + p.edits, 0)
  return {
    clips: points.length,
    words,
    errors,
    rate: errors / total,
    min: Math.min(...points.map((p) => p.speed)),
    max: Math.max(...points.map((p) => p.speed)),
  }
}

export function halves(points: Point[]) {
  const ordered = points.slice().sort((a, b) => a.speed - b.speed)
  const split = Math.floor(ordered.length / 2)
  return [pooled(ordered.slice(0, split)), pooled(ordered.slice(split))] as const
}

export function paceCsv(points: Point[]) {
  const header =
    'clip,category,reference_words,duration_ms,words_per_minute,systems,errors,exact_transcripts,wer'
  const lines = points.map(({ clip, words, speed, systems, edits, exact, rate }) =>
    [
      clip.id,
      clip.category,
      words,
      clip.endMs - clip.startMs,
      speed.toFixed(5),
      systems,
      edits,
      exact,
      rate.toFixed(10),
    ].join(','),
  )
  return [header, ...lines, ''].join('\r\n')
}

import type { Snapshot, Model, Clip } from '../core/types.ts'
import { indexPredictions, type Index } from '../core/summary.ts'

// Validate the full responses at build time. The reader needs only the
// transcript and edit counts for each model and recording.
type Result = [
  model: string,
  clip: string,
  text: string,
  counts: [number, number, number, number] | null,
]
export type Packed = { models: Model[]; results: Result[] }

export function pack(snapshot: Snapshot, clips: Clip[]): Packed {
  const index = indexPredictions(snapshot, clips)
  const results: Result[] = snapshot.predictions.map(({ model, clip, text }) => {
    const c = index.get(model)!.get(clip)!.counts
    return [model, clip, text, c && [c.referenceWords, c.substitutions, c.deletions, c.insertions]]
  })
  return { models: snapshot.models, results }
}

export function unpack({ models, results }: Packed, clips: Clip[]) {
  const inputs = new Map(clips.map((clip) => [clip.id, clip]))
  const index: Index = new Map(models.map((m) => [m.id, new Map()]))
  for (const [model, id, text, c] of results) {
    const clip = inputs.get(id)!
    const counts = c && {
      referenceWords: c[0],
      substitutions: c[1],
      deletions: c[2],
      insertions: c[3],
    }
    index.get(model)!.set(id, { clip, prediction: { text, cost: null }, counts })
  }
  return { models, index, transcriptCount: results.length }
}

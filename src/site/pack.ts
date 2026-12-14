import type { Snapshot, Prediction, Clip } from '../core/types.ts'
import { indexPredictions, type Index } from '../core/summary.ts'

// Static display data. Pair each transcript with its counts before sending it
// to the browser. The CLI and word diffs still run the scorer.
type Result = [prediction: Prediction, counts: [number, number, number, number] | null]
export type Packed = Pick<Snapshot, 'schema' | 'requestHash' | 'models'> & { results: Result[] }

export function pack(snapshot: Snapshot, clips: Clip[]): Packed {
  const { schema, requestHash, models, predictions } = snapshot
  const index = indexPredictions(snapshot, clips)
  const results: Result[] = predictions.map((p) => {
    const c = index.get(p.model)!.get(p.clip)!.counts
    return [p, c && [c.referenceWords, c.substitutions, c.deletions, c.insertions]]
  })
  return { schema, requestHash, models, results }
}

export function unpack(packed: Packed, clips: Clip[]) {
  const { schema, requestHash, models, results } = packed
  const inputs = new Map(clips.map((clip) => [clip.id, clip]))
  const index: Index = new Map(models.map((m) => [m.id, new Map()]))
  const predictions = results.map(([prediction, c]) => {
    const clip = inputs.get(prediction.clip)!
    const counts = c && {
      referenceWords: c[0],
      substitutions: c[1],
      deletions: c[2],
      insertions: c[3],
    }
    index.get(prediction.model)!.set(clip.id, { clip, prediction, counts })
    return prediction
  })
  // Preserve the exact response order and schema from the input snapshot.
  return { snapshot: { schema, requestHash, models, predictions }, index }
}

import { bootstrap, interval, pairedInterval } from './bootstrap.ts'
import { scored, type Row } from './summary.ts'
import type { Clip } from './types.ts'
import { errors, wer } from './wer.ts'

// Positive differences mean more errors for the primary system. Compare only
// completed pairs and keep event draws synchronized between both rows.
export function compare(
  first: Row,
  second: Row,
  clips: Clip[],
  config: { draws: number; seed: number },
) {
  if (first.model.id === second.model.id) throw new Error('Choose two different models.')
  const entries = [first, second].map((r) => new Map(r.entries.map((e) => [e.clip.id, e.counts])))
  const pairs = clips.filter(scored).map((clip) => {
    const a = entries[0].get(clip.id)
    const b = entries[1].get(clip.id)
    const gap = a && b ? errors(a) - errors(b) : null
    return { clip, a: a ? wer(a) : null, b: b ? wer(b) : null, gap }
  })
  const wins = pairs.filter((p) => p.gap !== null && p.gap < 0).length
  const ties = pairs.filter((p) => p.gap === 0).length
  const losses = pairs.filter((p) => p.gap !== null && p.gap > 0).length
  const results = bootstrap([first, second], clips, config)
  const a = results.get(first.model.id)
  const b = results.get(second.model.id)
  const rateGap = first.rate !== null && second.rate !== null ? first.rate - second.rate : null
  return {
    pairs,
    wins,
    ties,
    losses,
    rateGap,
    firstInterval: a ? interval(a) : null,
    gapInterval: a && b ? pairedInterval(a, b) : null,
  }
}

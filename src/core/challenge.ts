import { align, errors, sum, wer } from './wer.ts'
import { words } from './normalize.ts'
import { leaderboard, scored, type Index, type ScoredClip } from './summary.ts'
import { duration, type Clip, type Model } from './types.ts'

export const roundLength = 5
// The film ends with a repeatable set which contains none of its answers.
export const filmRound = 'c0de6223'
export const isSeed = (value: string) =>
  /^[a-f0-9]{8}$/i.test(value) && Number.parseInt(value, 16) > 0

// A shared link recreates just the selection. It contains no answer text.
// Start with one event per category and finish with an especially fast clip.
export function draw(clips: Clip[], seed: string) {
  if (!isSeed(seed)) throw new Error('Invalid challenge seed.')
  let state = Number.parseInt(seed, 16)
  const all = clips.filter(scored)
  const chosen: ScoredClip[] = []
  const seen = new Set<string>()
  const pick = (options: ScoredClip[]) => {
    if (!options.length) throw new Error('Insufficient eligible clips.')
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    const clip = options[Math.floor(((state >>> 0) / 2 ** 32) * options.length)]
    chosen.push(clip)
    seen.add(clip.event)
  }
  for (const category of ['Commentary', 'Coding', 'Gaming', 'Conversation'])
    pick(all.filter((c) => c.category === category && !seen.has(c.event)))
  const fastest = all
    .filter((c) => !seen.has(c.event))
    .map((clip) => ({ clip, speed: words(clip.reference).length / duration(clip) }))
    .sort((a, b) => b.speed - a.speed)
    .slice(0, 8)
  pick(fastest.map((item) => item.clip))
  return chosen
}

export function personal(
  selection: ScoredClip[],
  answers: string[],
  models: Model[],
  index: Index,
) {
  if (!answers.length || answers.length !== selection.length)
    throw new Error('Please finish the round.')
  const outcomes = selection.map((c, i) => align(c.reference, answers[i]).counts)
  const counts = sum(outcomes)
  const rate = wer(counts)
  const panel = leaderboard(models, index, selection).filter((r) => r.rate !== null)
  const exact = outcomes.filter((c) => !errors(c)).length
  const better = panel.filter((r) => r.rate! < rate).length
  const tied = panel.filter((r) => r.rate === rate).length
  return { outcomes, counts, rate, panel, exact, tied, rank: better + 1 }
}

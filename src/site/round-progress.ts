import { isSeed, roundLength } from '../core/challenge'
import { protocol } from './data'

export const answerLimit = 1500
const key = 'xqc-bench/challenge/' + protocol.edition
export type Progress = { seed: string; question: number; answers: string[]; draft: string }

// Hold at most one unfinished round. If storage is disabled, an in-memory copy
// still survives a visit to another page in the explorer.
let fallback: Progress | null | undefined
const shortText = (s: unknown) => typeof s === 'string' && s.length <= answerLimit
const unfinished = (p: Progress) =>
  p.question < roundLength && (p.draft !== '' || p.answers.length > 0)

export function savedRound(): Progress | null {
  if (fallback !== undefined) return fallback
  try {
    const json = sessionStorage.getItem(key)
    if (!json || json.length > 50000) return null
    const saved: Progress = JSON.parse(json)
    if (
      !saved ||
      typeof saved.seed !== 'string' ||
      !isSeed(saved.seed) ||
      !Number.isInteger(saved.question) ||
      saved.question < 0 ||
      !Array.isArray(saved.answers) ||
      !saved.answers.every(shortText) ||
      !shortText(saved.draft) ||
      !unfinished(saved)
    )
      return null
    const revealed = saved.answers.length - saved.question
    if (revealed !== 0 && (revealed !== 1 || saved.draft !== '')) return null
    return saved
  } catch {
    return null
  }
}

export function recordRound(next: Progress) {
  const saved = unfinished(next) ? next : null
  try {
    if (saved) sessionStorage.setItem(key, JSON.stringify(saved))
    else sessionStorage.removeItem(key)
    fallback = undefined
  } catch {
    fallback = saved
  }
}

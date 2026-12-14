import type { Clip, Model } from './types.ts'
import { words } from './normalize.ts'

export const phraseKey = (text: string) => words(text).join(' ')

type Line = { text: string; model: Model | null }
type SearchLine = Line & { key: string }
export type SearchResult = {
  excerpt?: Line
  matches: string[]
}

// Never join fields before searching. A phrase cannot start in one model's
// last sentence and finish in the next model's first sentence.
export function clipSearch(clip: Clip, lines: Line[]) {
  let metadata: string[] | undefined
  let transcripts: SearchLine[] | undefined
  return (key: string): SearchResult | undefined => {
    if (!key) return
    metadata ??= [clip.title, clip.id, clip.category].map(phraseKey)
    transcripts ??= [
      ...(clip.reference ? [{ text: clip.reference, model: null }] : []),
      ...lines,
    ].map((line) => ({ ...line, key: phraseKey(line.text) }))
    const hits = transcripts.filter((line) => line.key.includes(key))
    if (hits.length || metadata.some((item) => item.includes(key))) {
      return {
        excerpt: hits[0],
        matches: hits.flatMap((hit) => (hit.model ? [hit.model.id] : [])),
      }
    }
  }
}

export type Match = { before: string; match: string; after: string }

// Locate a normalized phrase in the untouched response. A single written
// token such as 1998 can account for several spoken words.
export function highlight(text: string, key: string): Match | undefined {
  if (!key) return
  const at = phraseKey(text).indexOf(key)
  if (at === -1) return
  let offset = 0
  let start = -1
  for (const token of text.matchAll(/\S+/gu)) {
    const cleaned = phraseKey(token[0])
    if (!cleaned) continue
    const next = offset + cleaned.length
    if (start < 0 && at < next) start = token.index
    if (at + key.length <= next) {
      let end = token.index + token[0].length
      const raw = text.slice(start, end)
      const lower = raw.toLowerCase()
      const exact = lower.indexOf(key)
      if (exact >= 0 && lower.length === raw.length) {
        start += exact
        end = start + key.length
      } else {
        const first = raw.search(/[\p{L}\p{M}\p{N}]/u)
        if (first >= 0) {
          start += first
          end -= raw.match(/[^\p{L}\p{M}\p{N}]+$/u)?.[0].length ?? 0
        }
      }
      return { before: text.slice(0, start), match: text.slice(start, end), after: text.slice(end) }
    }
    offset = next + 1
  }
}

// Keep enough context to read the line and omit only whole words.
export function excerpt({ before, match, after }: Match): Match {
  if (before.length + match.length + after.length <= 110) return { before, match, after }
  if (before.length > 50) before = '… ' + before.slice(-50).replace(/^\S*(?:\s+|$)/u, '')
  if (after.length > 62) after = after.slice(0, 62).replace(/(?:^|\s+)\S*$/u, '') + ' …'
  return { before, match, after }
}

import { words } from './normalize.ts'

export type Step =
  | { kind: 'equal'; word: string }
  | { kind: 'substitution'; word: string; expected: string }
  | { kind: 'insertion'; word: string }
  | { kind: 'deletion'; expected: string }

export type Counts = {
  referenceWords: number
  substitutions: number
  deletions: number
  insertions: number
}

export const errors = (c: Counts) => c.substitutions + c.deletions + c.insertions
export const wer = (c: Counts) => {
  if (!c.referenceWords) throw new RangeError('WER requires at least one reference word.')
  return errors(c) / c.referenceWords
}

export const sum = (items: Counts[]): Counts => {
  const total = { referenceWords: 0, substitutions: 0, deletions: 0, insertions: 0 }
  for (const item of items) {
    total.referenceWords += item.referenceWords
    total.substitutions += item.substitutions
    total.deletions += item.deletions
    total.insertions += item.insertions
  }
  return total
}

// Unit-cost word Levenshtein, one utterance at a time. Backtrack with a fixed
// preference for equal, then substitute, delete, insert. Ties affect the breakdown.
export function align(reference: string, transcript: string) {
  const a = words(reference)
  const b = words(transcript)
  if (!a.length) throw new RangeError('The reference is empty after normalization.')
  const width = b.length + 1
  const cost = new Uint32Array((a.length + 1) * width)
  for (let j = 0; j < width; j++) cost[j] = j
  for (let i = 1; i <= a.length; i++) {
    cost[i * width] = i
    for (let j = 1; j < width; j++) {
      const k = i * width + j
      cost[k] =
        a[i - 1] === b[j - 1]
          ? cost[k - width - 1]
          : 1 + Math.min(cost[k - width - 1], cost[k - width], cost[k - 1])
    }
  }

  const steps: Step[] = []
  const counts = { referenceWords: a.length, substitutions: 0, deletions: 0, insertions: 0 }
  let i = a.length
  let j = b.length
  while (i || j) {
    const k = i * width + j
    if (i && j && a[i - 1] === b[j - 1]) {
      steps.push({ kind: 'equal', word: b[--j] })
      i--
    } else if (i && j && cost[k] === cost[k - width - 1] + 1) {
      counts.substitutions++
      steps.push({ kind: 'substitution', expected: a[--i], word: b[--j] })
    } else if (i && cost[k] === cost[k - width] + 1) {
      counts.deletions++
      steps.push({ kind: 'deletion', expected: a[--i] })
    } else {
      counts.insertions++
      steps.push({ kind: 'insertion', word: b[--j] })
    }
  }
  return { steps: steps.reverse(), counts }
}

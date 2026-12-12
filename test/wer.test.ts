import test from 'node:test'
import assert from 'node:assert/strict'
import { words } from '../src/core/normalize.ts'
import { align, errors, sum, wer } from '../src/core/wer.ts'

test('normalization is case-, punctuation- and whitespace-insensitive, retaining speech', () => {
  assert.deepEqual(words("  I'm — I’M… uh,   VERY good.\n"), ['im', 'im', 'uh', 'very', 'good'])
  assert.deepEqual(words('X.Q.C. xQc  ＦＯＯ  résumé あいう 中文！'), [
    'xqc',
    'xqc',
    'foo',
    'résumé',
    'あいう',
    '中文',
  ])
  assert.deepEqual(words('?! --/ .'), [])
  assert.deepEqual(words('I, I, I said no-no-no.'), ['i', 'i', 'i', 'said', 'no', 'no', 'no'])
  assert.deepEqual(words('This is [music]'), ['this', 'is', 'music'])
  assert.notDeepEqual(words("I'll"), words('I will'))
  assert.notDeepEqual(words("can't"), words('can'))
})

test('normalization of numbers, dates and initials', () => {
  assert.deepEqual(words('6 consoles, 10 computers!'), words('six consoles TEN computers'))
  assert.deepEqual(words('A.I. 0 25 90°'), words('AI zero twenty-five ninety degrees'))
  assert.deepEqual(
    words('1994 1,000 2026 303 06 10000 3D'),
    words(
      'nineteen ninety-four one thousand two thousand twenty-six three hundred three 06 10000 3D',
    ),
  )
  assert.deepEqual(words('22-minute 100'), words('twenty two minute one hundred'))
})

test('empty speech, missing hypotheses and empty references are different', () => {
  assert.equal(wer(align('actual speech', '').counts), 1)
  assert.equal(align('actual speech', '...').counts.deletions, 2)
  assert.throws(() => align('...', 'ok'), /empty/)
  assert.throws(() => wer(sum([])), /reference/)
})

test('edit types and rates above 100%', () => {
  assert.deepEqual(align('I spoke clearly', 'You spoke').counts, {
    referenceWords: 3,
    substitutions: 1,
    deletions: 1,
    insertions: 0,
  })
  assert.equal(wer(align('one', 'one two three four').counts), 3)
  assert.equal(align('the the line', 'the line').counts.deletions, 1)
  assert.equal(align('the line', 'the the line').counts.insertions, 1)
  assert.equal(wer(align('3 words here', 'Three words here').counts), 0)
  assert.deepEqual(
    align('a b', 'b a').steps.map((s) => s.kind),
    ['substitution', 'substitution'],
  )
})

test('pool counts rather than averaging rates or matching between clips', () => {
  const first = align('one two', 'one')
  const second = align('a b c d e f g h', 'a b c d e f h')
  assert.equal(wer(sum([first.counts, second.counts])), 0.2)
  assert.equal(errors(sum([align('a', '').counts, align('b', 'a b').counts])), 2)
})

// Independent exhaustive oracle for all pairs of short strings.
const cost = (a: string[], b: string[]): number =>
  a.length === 0
    ? b.length
    : b.length === 0
      ? a.length
      : Math.min(
          1 + cost(a.slice(1), b),
          1 + cost(a, b.slice(1)),
          Number(a[0] !== b[0]) + cost(a.slice(1), b.slice(1)),
        )

test('alignment has minimum distance and reconstructs both texts with repeated words', () => {
  const strings = ['']
  for (let n = 1; n <= 4; n++)
    for (let i = 0; i < 2 ** n; i++)
      strings.push(
        [...i.toString(2).padStart(n, '0')].map((t) => (t === '0' ? 'a' : 'b')).join(' '),
      )
  for (const a of strings.slice(1))
    for (const b of strings) {
      const { steps, counts } = align(a, b)
      assert.equal(errors(counts), cost(words(a), words(b)))
      assert.equal(
        steps
          .flatMap((s) =>
            s.kind === 'insertion' ? [] : [s.kind === 'equal' ? s.word : s.expected],
          )
          .join(' '),
        a,
      )
      assert.equal(steps.flatMap((s) => (s.kind === 'deletion' ? [] : [s.word])).join(' '), b)
      assert.equal(counts.referenceWords, words(a).length)
    }
})

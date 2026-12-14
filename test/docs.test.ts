import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { clips, root } from '../scripts/dataset.ts'
import answers from '../results/responses.json' with { type: 'json' }
import scorecard from '../results/scorecard.json' with { type: 'json' }

const readme = readFileSync(join(root, 'README.md'), 'utf8')
const percentage = (rate: number, precision = 1) => (rate * 100).toFixed(precision) + '%'

test('README ranks, rates, intervals and exact counts reproduce the scorecard', () => {
  const table = readme.split('\n').filter((s) => /^\|\s*\d/.test(s))
  const rows = table.map((line) =>
    line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim()),
  )
  assert.deepEqual(
    rows,
    scorecard.results.map((r) => [
      String(r.rank),
      r.name,
      percentage(r.wer, 2),
      r.interval95.map((n) => percentage(n)).join('–'),
      String(r.exactClips),
    ]),
  )
})

test('the opening example matches the reference and the ten original predictions', () => {
  const clip = clips.find((c) => c.id === 'cursive')!
  const rows = answers.predictions.filter((p) => p.clip === clip.id)
  assert.ok(clip.reference?.startsWith('Uh, I speak cursive, yeah.'))
  assert.equal(rows.length, scorecard.results.length)
  assert.ok(rows.every((r) => /hieroglyphs/i.test(r.text) && !/cursive/i.test(r.text)))
  const whisper = rows.find((p) => p.model === 'openai/whisper-large-v3')!
  assert.ok(whisper.text.trimStart().startsWith('Icebreaker Xavier.'))
})

test('local documentation links and images resolve', () => {
  for (const file of ['README.md', 'docs/protocol.md']) {
    const path = join(root, file)
    const doc = readFileSync(path, 'utf8')
    for (const [, href] of doc.matchAll(/\]\(([^)#]+)[^)]*\)/g)) {
      if (!href.startsWith('https://')) assert.ok(existsSync(resolve(dirname(path), href)), href)
    }
  }
})

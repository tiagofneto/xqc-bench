import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clipSearch, excerpt, highlight, phraseKey } from '../src/core/search.ts'
import { clips, models } from '../scripts/dataset.ts'
import { release } from '../scripts/runs.ts'

const original = release()
const clip = clips.find((c) => c.id === 'cursive')!
const lines = original.predictions
  .filter((p) => p.clip === clip.id)
  .map((p) => ({ model: models.find((m) => m.id === p.model)!, text: p.text }))

test('a phrase belongs to one source, without crossing title, reference or response boundaries', () => {
  const find = clipSearch(clip, lines)
  const ice = find(phraseKey('Icebreaker Xavier'))
  assert.deepEqual(ice?.matches, ['openai/whisper-large-v3'])
  assert.match(ice!.excerpt!.text, /Icebreaker Xavier/)
  assert.equal(find('cursive')?.excerpt?.model, null)
  assert.equal(find('russian')?.matches.length, 5)
  assert.equal(find('hieroglyphs')?.matches.length, 10)
  assert.equal(find('cursive cursive'), undefined)
  assert.equal(find('conversation uh i'), undefined)
  assert.equal(find('shit icebreaker'), undefined)
  assert.equal(find(''), undefined)
  assert.equal(find('nonsense'), undefined)
  assert.equal(find('conversation')?.excerpt, undefined)
  assert.equal(find('icebreaker')?.matches.length, 4)
})

test('highlighting handles numbers, case, punctuation, non-Latin text and partial words', () => {
  for (const [source, query, expected] of [
    ['Hey, you’re here.', "you're", 'you’re'],
    ['He has $15, 25.', 'fifteen twenty-five', '15, 25'],
    ['…a B.B.C. documentary.', 'bbc', 'B.B.C'],
    ['  IceBREAKER  Xavier. ', 'icebreaker xavier', 'IceBREAKER  Xavier'],
    ['干什么？磨蹭什么呢？', '磨蹭', '磨蹭'],
    ['Morning, chat.', 'orni', 'orni'],
    ['See you in 1998.', 'nineteen', '1998'],
    ['You too, chat.', 'you too', 'You too'],
  ]) {
    const found = highlight(source, phraseKey(query))!
    assert.equal(found.match, expected)
    assert.equal(found.before + found.match + found.after, source)
  }
  assert.equal(highlight('Just a test', phraseKey('…')), undefined)
  assert.equal(highlight('Just a test', 'testing'), undefined)
})

test('all released references and transcripts survive highlighting verbatim', () => {
  const texts = [...original.predictions.map((p) => p.text), ...clips.map((c) => c.reference ?? '')]
  for (const raw of texts) {
    const terms = phraseKey(raw).split(' ').filter(Boolean)
    for (let i = 0; i < terms.length; i++) {
      const phrase = terms.slice(i, i + 3).join(' ')
      const found = highlight(raw, phrase)!
      assert.ok(found, phrase)
      assert.equal(found.before + found.match + found.after, raw)
      assert.ok(found.match.length)
      assert.equal(excerpt(found).match, found.match)
    }
  }
})

test('long results keep the search hit and mark the omitted words', () => {
  const found = highlight('left '.repeat(22) + 'Middle.' + ' right'.repeat(26), 'middle')!
  const compact = excerpt(found)
  assert.equal(compact.match, 'Middle')
  assert.match(compact.before, /^… (left )+$/u)
  assert.match(compact.after, /^\.( right)+ …$/u)
  assert.ok(compact.before.length + compact.after.length < 120)
})

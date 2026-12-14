import { join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { clips, models, protocol, readWav, root, sha256 } from './dataset.ts'
import { scored, wordCount, leaderboard, indexPredictions } from '../src/core/summary.ts'
import { duration, type Source } from '../src/core/types.ts'
import { words } from '../src/core/normalize.ts'
import origins from '../data/sources.json' with { type: 'json' }
import readings from '../data/listening.json' with { type: 'json' }
import crops from '../data/framing.json' with { type: 'json' }
import cueData from '../data/cues.json' with { type: 'json' }
import { trackFor } from '../src/core/cues.ts'

import { release } from './runs.ts'
import { report } from '../src/core/report.ts'
import metadata from '../results/run.json' with { type: 'json' }
import scorecard from '../results/scorecard.json' with { type: 'json' }

const sources: Record<string, Source> = origins
const listening: Record<string, { text: string; confidence: string }[]> = readings
const framing: Record<string, Record<string, number>> = crops
const tracks: Record<string, (string | number)[][]> = cueData
const ordered = (strings: string[]) => strings.slice().sort()
const ids = ordered(clips.map((c) => c.id))

function checkFiles(folder: string, extension: string) {
  assert.deepEqual(
    ordered(readdirSync(join(root, folder)).filter((f) => !f.startsWith('.'))),
    ids.map((k) => k + '.' + extension).sort(),
    folder,
  )
}

// The blind pass compared words before the scoring normalizer was specified.
// Replicate that exact conservative string comparison.
const readingKey = (s: string) =>
  s
    .toLowerCase()
    .replaceAll('-', ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
    .replace(/ +/g, ' ')

function verifyInputs() {
  assert.deepEqual(protocol.audio, { format: 'wav', sampleRate: 16000, channels: 1, bits: 16 })
  assert.deepEqual(ordered(Object.keys(listening)), ids)
  assert.deepEqual(ordered(Object.keys(tracks)), ordered(clips.filter(scored).map((c) => c.id)))
  assert.deepEqual(ordered(Object.keys(framing)), ids)
  assert.deepEqual(ordered(Object.keys(sources)), ordered([...new Set(clips.map((c) => c.source))]))
  assert.equal(new Set(ids).size, clips.length)
  assert.equal(new Set(clips.map((c) => c.sha256)).size, clips.length)
  assert.equal(new Set(models.map((m) => m.id)).size, models.length)
  checkFiles('data/audio', 'wav')
  checkFiles('public/media', 'mp4')
  checkFiles('public/covers', 'webp')
  checkFiles('public/thumbs', 'webp')

  for (const clip of clips) {
    const { id, source, startMs, endMs, reference } = clip
    trackFor(clip, tracks[id])
    assert.ok(clip.event.length && clip.title.length && clip.note.length, id)
    assert.ok(
      Number.isInteger(startMs) && startMs >= 0 && Number.isInteger(endMs) && endMs > startMs,
      id,
    )
    for (const value of Object.values(framing[id])) assert.ok(value >= 0 && value <= 1, id)
    const src = sources[source]
    assert.ok(src.title && src.channel && src.format, source)
    for (const href of [src.url, ...clip.evidence]) {
      const url = new URL(href)
      assert.equal(url.protocol, 'https:')
      assert.ok(
        ['www.youtube.com', 'www.reddit.com', 'clips.twitch.tv', 'x.com'].includes(url.hostname),
        id,
      )
    }
    for (const other of clips.filter((c) => c.id !== id && c.source === source))
      assert.ok(startMs >= other.endMs || endMs <= other.startMs, 'Overlapping cuts at ' + id)

    const checks = listening[id]
    assert.ok(
      checks.length &&
        checks.every((x) => x.text && ['low', 'medium', 'high'].includes(x.confidence)),
      id,
    )
    if (reference === null) {
      assert.equal(clip.review, 'Unresolved', id)
    } else {
      assert.ok(words(reference).length > 0, id)
      const matching = checks.filter((r) => readingKey(reference) === readingKey(r.text))
      assert.ok(matching.length, 'No corroborating blind pass for ' + id)
      const high =
        matching.length === checks.length && matching.every((r) => r.confidence === 'high')
      assert.equal(clip.review, high ? 'Agreement' : 'Reviewed', id)
    }

    // Validate the canonical 44-byte PCM header, declared length and bytes.
    const wav = readWav(clip)
    const bytes = (endMs - startMs) * 32
    assert.equal(wav.length, 44 + bytes, id)
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF', id)
    assert.equal(wav.readUInt32LE(4), 36 + bytes, id)
    assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ', id)
    assert.deepEqual(
      [16, 20, 22, 24, 28, 32, 34].map((i) =>
        [16, 24, 28].includes(i) ? wav.readUInt32LE(i) : wav.readUInt16LE(i),
      ),
      [16, 1, 1, 16000, 32000, 2, 16],
      id,
    )
    assert.equal(wav.toString('ascii', 36, 40), 'data', id)
    assert.equal(wav.readUInt32LE(40), bytes, id)
    for (const [dir, ext] of [
      ['media', 'mp4'],
      ['thumbs', 'webp'],
      ['covers', 'webp'],
    ]) {
      const file = readFileSync(join(root, 'public', dir, id + '.' + ext))
      assert.ok(
        file.length > 256 &&
          (ext === 'mp4'
            ? file.toString('ascii', 4, 8) === 'ftyp'
            : file.toString('ascii', 8, 12) === 'WEBP'),
        id,
      )
    }
  }
  const eligible = clips.filter(scored)
  const seconds = eligible.reduce((n, c) => n + duration(c), 0)
  console.log(
    `Verified ${clips.length} unique WAVs + previews from ${Object.keys(sources).length} uploads.`,
  )
  console.log(
    `${eligible.length} scored • ${new Set(eligible.map((c) => c.event)).size} events • ${seconds.toFixed(3)}s • ${wordCount(clips)} words`,
  )
}

verifyInputs()

function verifyRelease() {
  for (const [file, digest] of Object.entries(metadata.sha256)) {
    assert.equal(sha256(readFileSync(join(root, file))), digest, file)
  }
  const snapshot = release()
  assert.deepEqual(snapshot.models, models)
  assert.equal(snapshot.predictions.length, models.length * clips.length)
  assert.equal(metadata.edition, protocol.edition)
  assert.equal(metadata.successful, snapshot.predictions.length)
  assert.equal(metadata.successful + metadata.retries, metadata.attempts)
  assert.equal(metadata.blankResponses, snapshot.predictions.filter((p) => !p.text.trim()).length)
  assert.equal(metadata.inputSeconds, clips.reduce((n, c) => n + c.endMs - c.startMs, 0) / 1000)
  for (const p of snapshot.predictions) {
    assert.ok(
      Date.parse(p.date) >= Date.parse(metadata.startedAt) &&
        Date.parse(p.date) <= Date.parse(metadata.completedAt),
    )
    assert.ok(Number.isInteger(p.latencyMs) && p.latencyMs >= 0)
    assert.ok(p.cost === null || (Number.isFinite(p.cost) && p.cost >= 0))
  }
  const index = indexPredictions(snapshot, clips)
  const rows = leaderboard(models, index, clips)
  assert.deepEqual(report(rows, clips, protocol.resampling), scorecard)
  console.log(
    `Matched all ${metadata.successful} saved responses and ${rows.length} scores, including paired intervals.`,
  )
}

verifyRelease()

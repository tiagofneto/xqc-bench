import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { root, clips } from '../scripts/dataset.ts'
import features from '../data/features.json' with { type: 'json' }
import streams from '../data/streams.json' with { type: 'json' }

test('offer smaller streams for recordings above 1.5 Mbps', () => {
  const expected: string[] = []
  for (const clip of clips) {
    const folders = ['media']
    if (features.some((entry) => entry.id === clip.id)) folders.push('featured')
    for (const folder of folders) {
      const file = folder + '/' + clip.id + '.mp4'
      const bits = statSync(join(root, 'public', file)).size * 8
      if (bits / (clip.endMs - clip.startMs) > 1500) expected.push(file)
    }
  }
  assert.deepEqual([...streams].sort(), expected.sort())
})

// Read the two tracks in the indexed MP4s produced by scripts/media.py.
// Compare decoded size and timing without requiring an FFmpeg installation.
function format(path: string) {
  const bytes = readFileSync(path)
  const moov = bytes.indexOf('moov')
  const mdat = bytes.indexOf('mdat')
  assert.ok(moov > 0 && mdat > moov, path)
  const header = bytes.subarray(moov, mdat)
  assert.ok(header.includes('avc1') && header.includes('mp4a'), path)
  const rate = header.indexOf('btrt', header.indexOf('avc1'))
  assert.ok(rate > 0 && header.readUInt32BE(rate + 12) > 0, path)
  function tracks(box: string, value: (data: Buffer) => number[]) {
    const first = header.indexOf(box)
    const second = header.indexOf(box, first + 4)
    assert.ok(first > 0 && second > first, path)
    return [first, second].map((p) => value(header.subarray(p + 4)))
  }
  return {
    // ISO base media file headers use 32-bit fields for version 0.
    size: tracks('tkhd', (data) => [data.readUInt32BE(76), data.readUInt32BE(80)]),
    timing: tracks('mdhd', (data) => {
      assert.equal(data[0], 0)
      return [data.readUInt32BE(12), data.readUInt32BE(16)]
    }),
    // Both video and audio start on the same timeline as the originals.
    edits: tracks('elst', (data) => {
      assert.equal(data[0], 0)
      return [data.readUInt32BE(8), data.readInt32BE(12)]
    }),
    samples: tracks('stsz', (data) => [data.readUInt32BE(8)]),
  }
}

test('streaming copies preserve picture dimensions, frame count and audio timing', () => {
  for (const file of streams) {
    const original = join(root, 'public', file)
    const stream = join(root, 'streams', file)
    assert.ok(statSync(stream).size < statSync(original).size, file)
    assert.deepEqual(format(stream), format(original), file)
  }
})

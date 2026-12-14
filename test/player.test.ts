import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { clips, root } from '../scripts/dataset.ts'
import features from '../data/features.json' with { type: 'json' }
import {
  bufferedThroughEnd,
  confirmSeek,
  queueSeek,
  recoverBufferedPlayback,
} from '../src/site/buffering.ts'

test('all web MP4s have early indexes, bitrate metadata and no empty leading edits', () => {
  const expected = {
    media: clips.map((c) => c.id),
    featured: features.map((f) => f.id),
  }
  for (const [name, ids] of Object.entries(expected)) {
    const dir = join(root, 'public', name)
    const files = readdirSync(dir).filter((f) => f.endsWith('.mp4'))
    assert.deepEqual(files.sort(), ids.map((id) => id + '.mp4').sort())
    for (const file of files) {
      const mp4 = readFileSync(join(dir, file))
      const moov = mp4.indexOf('moov'),
        data = mp4.indexOf('mdat'),
        video = mp4.indexOf('avc1', moov)
      const rate = mp4.indexOf('btrt', video)
      assert.ok(moov > 0 && video > moov && rate > video && rate < data, file)
      assert.equal(mp4.readUInt32BE(rate - 4), 20, file)
      assert.ok(mp4.readUInt32BE(rate + 12) > 0, file)
      // These short FFmpeg encodes have version 0 edit lists, video then
      // audio. A first media time of -1 delays that track with a gap.
      const picture = mp4.indexOf('elst', moov)
      const sound = mp4.indexOf('elst', picture + 4)
      assert.ok(moov < picture && picture < video && video < sound && sound < data, file)
      for (const edit of [picture, sound]) {
        assert.equal(mp4[edit + 4], 0, file)
        assert.ok(mp4.readUInt32BE(edit + 8) > 0, file)
        assert.ok(mp4.readInt32BE(edit + 16) >= 0, file)
      }
    }
  }
})

test('a late buffered range can cover the current word without covering an earlier choice', () => {
  const media = {
    duration: 4,
    buffered: { length: 2, start: (i) => [0, 3][i], end: (i) => [1.5, 3.98][i] },
  } as HTMLMediaElement
  assert.equal(bufferedThroughEnd(media), false)
  assert.equal(bufferedThroughEnd(media, 1), false)
  assert.equal(bufferedThroughEnd(media, 3.25), true)
})

test('a queued seek reports acceptance immediately and can be reset before playback', () => {
  const media = { currentTime: 0, readyState: 0 } as HTMLMediaElement
  assert.equal(queueSeek(media, 1.52), true)
  assert.equal(media.currentTime, 1.52)
  assert.equal(queueSeek(media, 0), true)
  assert.equal(media.currentTime, 0)
})

test('metadata corrects a deferred seek but leaves a moving clock alone', () => {
  const media = { currentTime: 1.52, readyState: 1 } as HTMLMediaElement
  media.currentTime += 0.012
  confirmSeek(media, 1.52)
  assert.equal(media.currentTime, 1.532)
  media.currentTime = 0
  confirmSeek(media, 1.52)
  assert.equal(media.currentTime, 1.52)
})

test('a decoder that rejects seeks while loading can still start after metadata', () => {
  let time = 0
  const pending = {
    readyState: 0,
    set currentTime(value: number) {
      if (!this.readyState) throw new DOMException('No metadata', 'InvalidStateError')
      time = value
    },
    get currentTime() {
      return time
    },
  }
  const element = pending as HTMLMediaElement
  assert.equal(queueSeek(element, 23.5), false)
  assert.equal(time, 0)
  pending.readyState = 1
  confirmSeek(element, 23.5)
  assert.equal(time, 23.5)
})

test('a decoder that silently ignores a seek needs the same fallback', () => {
  const media = {
    readyState: 0,
    set currentTime(_value: number) {},
    get currentTime() {
      return 0
    },
  } as HTMLMediaElement
  assert.equal(queueSeek(media, 1.52), false)
})

// Simulate the event sequence of an MP4 that has played one frame and
// enters 'waiting' while it still has the full duration in its buffer.
function media() {
  const state = Object.assign(new EventTarget(), {
    duration: 2,
    currentTime: 0.07,
    HAVE_CURRENT_DATA: 2,
    HAVE_FUTURE_DATA: 3,
    playbackRate: 1,
    loop: false,
    readyState: 2,
    ended: false,
    paused: false,
    seeking: false,
    error: null as Error | null,
    isConnected: true,
    buffered: { length: 1, start: () => 0, end: () => 2 },
  })
  const cleanup = recoverBufferedPlayback(state as unknown as HTMLVideoElement)
  const emit = (type: string) => state.dispatchEvent(new Event(type))
  return { state, emit, cleanup }
}

test('recovery checks progress and attempts one minimal seek for the same stall', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { state, cleanup, emit } = media()
  emit('waiting')
  t.mock.timers.tick(500)
  assert.equal(state.currentTime, 0.07)
  t.mock.timers.tick(500)
  assert.equal(state.currentTime, 0.07 + 0.001)
  emit('stalled')
  t.mock.timers.tick(1000)
  assert.equal(state.currentTime, 0.07 + 0.001)
  state.currentTime = 0.8
  emit('waiting')
  t.mock.timers.tick(1000)
  assert.equal(state.currentTime, 0.8 + 0.001)
  cleanup()
})

test('normal buffering, manual controls, progress and navigation all prevent recovery', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const event of ['pause', 'seeking', 'playing', 'ended']) {
    const { state, emit, cleanup } = media()
    emit('waiting')
    emit(event)
    t.mock.timers.tick(1500)
    assert.equal(state.currentTime, 0.07, event)
    cleanup()
  }
  for (const partial of [
    { paused: true },
    { seeking: true },
    { ended: true },
    { error: new Error('failed') },
    { currentTime: 0.71 },
    { isConnected: false },
    { readyState: 4 },
    { currentTime: 1.9999 },
    { buffered: { length: 1, start: () => 0, end: () => 0.75 } },
    { buffered: { length: 1, start: () => 0.5, end: () => 2 } },
  ]) {
    const { state, emit, cleanup } = media()
    emit('waiting')
    Object.assign(state, partial)
    const expected = state.currentTime
    t.mock.timers.tick(1500)
    assert.equal(state.currentTime, expected)
    cleanup()
  }
  const { state, emit, cleanup } = media()
  emit('waiting')
  cleanup()
  emit('stalled')
  t.mock.timers.tick(1500)
  assert.equal(state.currentTime, 0.07)
})

test('a fully buffered half-speed WAV still needs progress after a reported seek', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { state, emit, cleanup } = media()
  Object.assign(state, { readyState: 4, currentTime: 1.59, playbackRate: 0.5 })
  emit('seeked')
  emit('playing')
  t.mock.timers.tick(1000)
  assert.equal(state.currentTime, 1.59 + 0.001)
  emit('seeked')
  emit('playing')
  t.mock.timers.tick(1000)
  assert.equal(state.currentTime, 1.59 + 0.001)
  cleanup()
})

test('normal progress, looping and stopped clocks never trigger a seek', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const partial of [
    { currentTime: 0.5 },
    { loop: true },
    { playbackRate: 0 },
    { paused: true },
  ]) {
    const { state, emit, cleanup } = media()
    state.readyState = 4
    emit('playing')
    Object.assign(state, partial)
    const expected = state.currentTime
    t.mock.timers.tick(1000)
    assert.equal(state.currentTime, expected)
    cleanup()
  }
})

// Canonical 44-byte WAV header validated in scripts/verify.ts. Compress the
// dynamic range of RMS values for a readable preview even on quieter clips.
export function waveform(wav: Buffer, bars = 240) {
  const samples = (wav.length - 44) / 2
  if (!Number.isInteger(bars) || bars < 1 || bars > samples)
    throw new RangeError('Invalid waveform size.')
  const bins = Array.from({ length: bars }, (_, i) => {
    const from = Math.floor((i * samples) / bars)
    const to = Math.floor(((i + 1) * samples) / bars)
    let sum = 0
    for (let n = from; n < to; n++) {
      const sample = wav.readInt16LE(44 + 2 * n)
      sum += sample * sample
    }
    return Math.sqrt(sum / (to - from))
  })
  const max = Math.max(1, ...bins)
  return bins.map((b) => Math.round(100 * (b / max) ** 0.68))
}

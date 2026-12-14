import variants from '../../data/streams.json'

type Connection = { saveData?: boolean; effectiveType?: string; downlink?: number }

// Use a browser hint when available. No speed test, network listener or
// extra request. The player keeps its choice until the next recording.
export function videoSource(path: string) {
  if (import.meta.env.MODE === 'portable' || location.protocol === 'file:') return path
  const file = path.slice(2)
  const overview = file === 'overview/film.mp4'
  if (!path.startsWith('./') || (!overview && !variants.includes(file))) return path
  const link = (navigator as Navigator & { connection?: Connection }).connection
  if (!link) return path
  const rate = link.downlink ?? 0
  const limited =
    link.saveData ||
    (rate > 0 && rate < 3.5) ||
    ['slow-2g', '2g', '3g'].includes(link.effectiveType ?? '')
  if (!limited) return path
  return overview ? './overview/compact.mp4' : './streams/' + file
}

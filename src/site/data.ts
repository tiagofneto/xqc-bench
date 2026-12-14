import archive from 'virtual:bench'
import manifest from '../../data/clips.json'
import originals from '../../data/sources.json'
import settings from '../../data/protocol.json'
import panel from '../../data/models.json'
import cues from '../../data/cues.json'
import { trackFor } from '../core/cues.ts'
import featureList from '../../data/features.json'
import { type Clip, type Source } from '../core/types.ts'
import { leaderboard, scored } from '../core/summary.ts'
import { unpack } from './pack'
import { pace } from '../core/pace.ts'
import { two } from './time'
export { two, timing } from './time'
const inputs = import.meta.glob<string>('/data/audio/*.wav', {
  query: '?url',
  import: 'default',
  eager: true,
})
export const { peaks, overview, exchanges } = archive
export const clips: Clip[] = manifest
export const { snapshot, index } = unpack(archive.packed, clips)
const rawTracks: Record<string, (string | number)[][]> = cues
export const tracks = Object.fromEntries(clips.map((c) => [c.id, trackFor(c, rawTracks[c.id])]))
export const sources: Record<string, Source> = originals
export const protocol = settings
export const models = snapshot.models
export const custom = models.length > panel.models.length
export const eligible = clips.filter(scored)
export const unresolved = clips.filter((c) => !scored(c))
export const standings = leaderboard(models, index, clips)
export const features = featureList.map((f) => clips.find((c) => c.id === f.id)!)
export const categories = Array.from(new Set(clips.map((c) => c.category))).sort()
export const github = 'https://github.com/tiagofneto/xqc-bench'
export const wav = (clip: Clip) => inputs['/data/audio/' + clip.id + '.wav']
export const media = (folder: string, clip: Clip, ext = 'webp') =>
  './' + folder + '/' + clip.id + '.' + ext
export const wpm = (c: Clip) => (scored(c) ? Math.round(pace(c)) : null)
export const numberOf = (clip: Clip) => two(clips.indexOf(clip) + 1)
export const clipLink = (clip: Clip, model?: string) =>
  '#/clips/' + clip.id + (model ? '?model=' + encodeURIComponent(model) : '')
export const modelLink = (id: string) => '#/models/' + id
export const modelPage = (id: string) => 'https://openrouter.ai/' + id
export function originalLink(clip: Clip) {
  const source = sources[clip.source]
  const url = new URL(source.url)
  if (source.platform === 'YouTube')
    url.searchParams.set('t', Math.floor(clip.startMs / 1000) + 's')
  return url.href
}
export const scoreOptions = [
  { value: 'all', label: 'All scored clips' },
  ...categories,
  { value: 'agreement', label: 'High confidence' },
]
export function scoreFilter(params: URLSearchParams) {
  const choice = params.get('set')
  return choice && scoreOptions.some((o) => (typeof o === 'string' ? o : o.value) === choice)
    ? choice
    : 'all'
}
export function selectedAudio(filter: string) {
  if (filter === 'agreement') return clips.filter((c) => c.review === 'Agreement')
  if (categories.includes(filter)) return clips.filter((c) => c.category === filter)
  return clips
}
export function subset(filter: string) {
  return selectedAudio(filter).filter(scored)
}

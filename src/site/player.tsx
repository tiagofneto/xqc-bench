import type { Ref, ReactNode } from 'react'
import { type Clip, duration } from '../core/types.ts'
import { media, peaks, tracks, wav } from './data'
import { Playback, type PlayHandle } from './playback'
import { videoSource } from './streams'
export type { PlayHandle } from './playback'
type Mode = 'featured' | 'detail' | 'blind'
type Props = {
  clip: Clip
  mode?: Mode
  overlay?: (ended: boolean) => ReactNode
  dock?: boolean
  ref?: Ref<PlayHandle>
  startMs?: number
  onCueChange?: (index: number) => void
}

export function Player({ clip, mode = 'detail', ...props }: Props) {
  const featured = mode === 'featured'
  const blind = mode === 'blind'
  const assets = {
    title: blind ? '' : clip.title,
    samples: peaks[clip.id],
    total: duration(clip),
    source: wav(clip),
    video: blind
      ? undefined
      : () => videoSource(media(featured ? 'featured' : 'media', clip, 'mp4')),
    cover: blind ? '' : media(featured ? 'featured' : 'covers', clip),
    track: mode === 'detail' ? tracks[clip.id] : [],
  }
  return (
    <Playback key={clip.id + '-' + (props.startMs ?? 0)} mode={mode} assets={assets} {...props} />
  )
}

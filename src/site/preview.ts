import { useEffect, useRef, useState } from 'react'
import { duration, type Clip } from '../core/types'
import { wav } from './data'

// A single player follows the selected recording across the clip list.
export function usePreview() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [active, setActive] = useState<Clip | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')

  function detach() {
    const node = audio.current
    if (!node) return
    audio.current = null
    node.onended = node.onpause = node.ontimeupdate = null
    node.pause()
    node.removeAttribute('src')
    node.load()
  }
  useEffect(() => detach, [])

  function stop() {
    audio.current?.pause()
    setActive(null)
  }

  async function toggle(clip: Clip) {
    if (active === clip) {
      stop()
      return
    }
    const path = wav(clip)
    if (audio.current?.getAttribute('src') !== path) detach()
    setError('')
    if (!audio.current) {
      const sound = new Audio(path)
      audio.current = sound
      setProgress(0)
      sound.onpause = () => {
        if (sound.paused) stop()
      }
      sound.onended = () => {
        setActive(null)
        setProgress(0)
      }
      sound.ontimeupdate = () => setProgress(sound.currentTime / duration(clip))
    }
    const sound = audio.current
    setActive(clip)
    try {
      await sound.play()
    } catch (e) {
      if (audio.current === sound && (e as Error).name !== 'AbortError') {
        setActive(null)
        detach()
        setError('Audio unavailable. Press play to try again.')
      }
    }
  }
  return { toggle, stop, progress, active, error }
}

// Set the start position before play(). WebKit can briefly report zero in
// loadedmetadata even though the decoder is already at the requested word.
// Check acceptance immediately so that word doesn't start twice.
export function queueSeek(media: HTMLMediaElement, seconds: number) {
  if (media.currentTime === seconds) return true
  try {
    media.currentTime = seconds
    return Math.abs(media.currentTime - seconds) <= 1 / 30
  } catch (error) {
    // Older players only accept seeks when the media duration is known.
    if (media.readyState || !(error instanceof DOMException && error.name === 'InvalidStateError'))
      throw error
    return false
  }
}

// A paused seek or one refused before metadata still needs a start position.
export function confirmSeek(media: HTMLMediaElement, seconds: number) {
  if (Math.abs(media.currentTime - seconds) > 1 / 30) media.currentTime = seconds
}

// Audio and picture can end up to a frame apart.
export function bufferedThroughEnd(media: HTMLMediaElement, from = 0) {
  const { buffered, duration } = media
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= from && buffered.end(i) >= duration - 0.04) return true
  }
  return false
}

// On WebKit a fully downloaded MP4 can enter HAVE_CURRENT_DATA after
// playing the first few frames, then wait indefinitely without an error.
// A WAV seek at half speed can also report "playing" with a frozen clock.
// A 1 ms seek makes the decoder check the buffer again. Never call play(),
// interrupt a working stream or keep retrying the same position.
export function recoverBufferedPlayback(media: HTMLMediaElement) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = -1
  const clear = () => clearTimeout(timer)
  const reset = () => {
    clear()
    last = -1
  }
  function watch(afterSeek: boolean) {
    clear()
    const position = media.currentTime
    timer = setTimeout(() => {
      const { currentTime, duration } = media
      if (
        !media.isConnected ||
        media.paused ||
        media.loop ||
        media.playbackRate <= 0 ||
        media.ended ||
        media.seeking ||
        media.error ||
        (media.readyState !== media.HAVE_CURRENT_DATA &&
          !(afterSeek && media.readyState >= media.HAVE_FUTURE_DATA)) ||
        Math.abs(currentTime - position) > 0.01 ||
        Math.abs(currentTime - last) < 0.1 ||
        currentTime + 0.001 >= duration ||
        !bufferedThroughEnd(media, currentTime)
      )
        return
      last = currentTime
      media.currentTime = currentTime + 0.001
    }, 850)
  }
  const waiting = () => watch(false)
  const checkClock = () => {
    clear()
    if (!media.paused && media.currentTime > 0 && media.readyState >= media.HAVE_FUTURE_DATA) {
      watch(true)
    }
  }
  const events = {
    waiting,
    stalled: waiting,
    playing: checkClock,
    seeked: checkClock,
    seeking: clear,
    pause: reset,
    ended: reset,
    emptied: reset,
  }
  for (const [event, fn] of Object.entries(events)) media.addEventListener(event, fn)
  return () => {
    clear()
    for (const [event, fn] of Object.entries(events)) media.removeEventListener(event, fn)
  }
}

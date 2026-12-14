import { useLayoutEffect, useState, useSyncExternalStore } from 'react'

type Position = { top: number; focus?: string; hash?: string }
type Visit = { hash: string; key: number; restore?: Position }

// WebKit can reject rapid replaceState calls. Keep the controls synchronous.
// Allow a burst, then coalesce address-bar edits to the latest selection.
let nextSlot = 0
let pending: { from: string; hash: string; timer: number } | undefined
function clearEdit() {
  if (pending) window.clearTimeout(pending.timer)
  pending = undefined
}
function replace(state: unknown, hash?: string) {
  try {
    history.replaceState(state, '', hash)
    return true
  } catch (e) {
    if (!(e instanceof DOMException) || e.name !== 'SecurityError') throw e
    return false
  }
}
export function replaceHash(hash: string) {
  clearEdit()
  const from = location.href
  let retries = 0
  if (hash === location.hash) return
  function save() {
    // The address changes before hashchange runs. If a retry lands in
    // that gap, let navigate() save the edit for Back and clear it there.
    if (from !== location.href) return
    pending = undefined
    const now = performance.now()
    const wait = nextSlot - now - 3000
    if (wait <= 0 && replace(history.state, hash)) {
      nextSlot = Math.max(nextSlot, now) + 170
      return
    }
    const timer =
      wait > 0
        ? window.setTimeout(save, Math.ceil(wait))
        : retries++ < 2
          ? window.setTimeout(save, 500)
          : 0
    pending = { from, hash, timer }
  }
  save()
}
export function pageLink(pathOnly: boolean) {
  const hash = pending?.from === location.href ? pending.hash : location.hash
  // Reader controls live in the fragment. Leave any hosting or referral
  // parameters on the original page when the reader copies a link.
  return pathOnly ? hash : new URL(hash, location.origin + location.pathname).href
}

// Filter changes replace the hash in place. A new navigation, even one
// back to the original hash, should initialize controls from the new URL.
export function useVisit() {
  const [visit, setVisit] = useState<Visit>(() => ({ hash: location.hash, key: 0 }))
  useLayoutEffect(() => {
    const saved = new Map<string, Position>()
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    let key = 0
    const base = Date.now().toString(36) + '-'
    let entry = base + key
    function mark() {
      replace({ ...history.state, xqcVisit: entry })
    }
    mark()
    function navigate(event: HashChangeEvent) {
      const link = document.activeElement
      saved.set(entry, {
        top: window.scrollY,
        hash: pending?.from === event.oldURL ? pending.hash : undefined,
        focus:
          link instanceof HTMLAnchorElement && link.closest('main')
            ? (link.getAttribute('href') ?? undefined)
            : undefined,
      })
      clearEdit()
      if (saved.size > 100) saved.delete(saved.keys().next().value!)
      key++
      const existing = history.state?.xqcVisit
      const restore = saved.get(existing)
      entry = restore ? existing : base + key
      if (!restore) mark()
      if (restore?.hash) replaceHash(restore.hash)
      setVisit({ hash: restore?.hash ?? location.hash, key, restore })
    }
    window.addEventListener('hashchange', navigate)
    return () => {
      clearEdit()
      history.scrollRestoration = previous
      window.removeEventListener('hashchange', navigate)
    }
  }, [])
  return visit
}

export function positionPage({ key, restore }: Visit) {
  // Let the browser handle a fresh page. Focusing main here would skip the
  // header on the first Tab and force layout before the first paint.
  if (key === 0) return
  const main = document.getElementById('main')
  if (!main) return
  const link =
    restore?.focus &&
    [...main.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
      (el) => el.getAttribute('href') === restore.focus,
    )
  window.scrollTo(0, restore?.top ?? 0)
  ;(link || main).focus({ preventScroll: true })
}

// Keep focus order aligned with the visible order when paired panels stack.
const narrow = window.matchMedia('(max-width: 865px)')
function subscribeWidth(notify: () => void) {
  narrow.addEventListener('change', notify)
  return () => narrow.removeEventListener('change', notify)
}

export function useSingleColumn() {
  return useSyncExternalStore(subscribeWidth, () => narrow.matches)
}

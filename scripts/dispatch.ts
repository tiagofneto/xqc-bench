import { setTimeout as delay } from 'node:timers/promises'
import { exposure, type Attempt, type Pair, type Run } from './runs.ts'
import type { Reply } from './openrouter.ts'

// Applies only to this short-clip corpus. This is a conservative allowance,
// not a price quote. Only the provider can enforce a hard dollar cap.
export const reserveUsd = 0.02
const maxAttempts = 3

type Options = {
  run: Run
  jobs: Pair[]
  budget: number
  concurrency: number
  send: (pair: Pair) => Promise<Reply>
  persist: (run: Run) => void
  progress?: (attempt: Attempt, completed: number) => void
  sleep?: (ms: number) => Promise<void>
  stop?: () => boolean
}

export async function dispatch({
  run,
  jobs,
  budget,
  concurrency,
  send,
  persist,
  progress,
  sleep = delay,
  stop,
}: Options) {
  if (!Number.isFinite(budget) || budget <= 0) throw new RangeError('Set a positive budget.')
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8)
    throw new RangeError('Concurrency must be 1–8.')
  let cursor = 0
  let completed = 0
  let halted = ''
  const failed = new Set<string>()
  // Only reservations from this process can clear while we wait. A pending
  // entry left by an interrupted invocation remains reserved on disk.
  let active = 0
  const waiting = new Set<() => void>()

  async function processPair(pair: Pair) {
    const { clip, model } = pair
    for (let i = 0; i < maxAttempts; i++) {
      while (exposure(run) + reserveUsd > budget + 1e-12) {
        if (halted || stop?.() || failed.has(model.id)) return
        if (!active) {
          halted = 'Budget guard reached. Allow $' + reserveUsd.toFixed(2) + ' for another request.'
          return
        }
        await new Promise<void>((ready) => waiting.add(ready))
      }
      if (halted || stop?.() || failed.has(model.id)) return
      const attempt: Attempt = {
        clip: clip.id,
        model: model.id,
        sha256: clip.sha256,
        date: new Date().toISOString(),
        reserve: reserveUsd,
        status: 'pending',
        cost: null,
      }
      run.attempts.push(attempt)
      if (!run.models.some((m) => m.id === model.id)) run.models.push(model)
      persist(run)
      const start = performance.now()
      active++
      let reply: Reply
      try {
        reply = await send(pair)
        const latencyMs = Math.round(performance.now() - start)
        Object.assign(attempt, {
          latencyMs,
          http: reply.http,
          cost: reply.cost,
          error: reply.error,
        })
        if (reply.data) {
          attempt.status = 'ok'
          run.predictions.push({
            clip: clip.id,
            model: model.id,
            sha256: clip.sha256,
            date: attempt.date,
            latencyMs,
            cost: reply.cost,
            ...reply.data,
          })
          completed++
        } else {
          attempt.status = 'failed'
        }
        persist(run)
        progress?.(attempt, completed)
        if (exposure(run) > budget + 1e-12)
          halted = 'Reported cost exceeds the budget. No new requests will be sent.'
        if (reply.data || halted) return
        if ([401, 402, 403].includes(reply.http ?? 0)) {
          halted =
            'OpenRouter rejected this request (' + reply.http + '). Check your account and key.'
          return
        }
        if (!reply.transient || i + 1 >= maxAttempts || (reply.retryAfter ?? 0) > 60) {
          failed.add(model.id)
          return
        }
      } catch (e) {
        halted = 'Unable to continue.'
        throw e
      } finally {
        active--
        for (const ready of waiting) ready()
        waiting.clear()
      }
      await sleep(Math.max(1000 * 2 ** i, (reply.retryAfter ?? 0) * 1000))
    }
  }

  async function worker() {
    try {
      while (!halted && !stop?.() && cursor < jobs.length) {
        const job = jobs[cursor++]
        await processPair(job)
      }
    } catch (e) {
      halted = 'Unable to continue.'
      throw e
    }
  }
  // Await all in-flight requests before releasing the file lock, even on failure.
  const results = await Promise.allSettled(Array.from({ length: concurrency }, worker))
  for (const result of results) if (result.status === 'rejected') throw result.reason
  return {
    completed,
    halted: halted || (stop?.() ? 'Interrupted. Completed requests saved.' : ''),
    failed: [...failed],
  }
}

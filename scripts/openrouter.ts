import type { Model, Prediction } from '../src/core/types.ts'
import { models, protocol, readWav } from './dataset.ts'
import type { Pair } from './runs.ts'

const endpoint = 'https://openrouter.ai/api/v1/audio/transcriptions'
export const modelPattern =
  /^[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9][a-zA-Z0-9_.-]*(?::[a-zA-Z0-9_.-]+)?$/
function nonnegative(x: unknown) {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined
}

export function asModel(id: string, name?: string): Model {
  if (!modelPattern.test(id))
    throw new Error('Expected a transcription slug such as deepgram/nova-3.')
  const pinned = models.find((m) => m.id === id)
  if (pinned) return pinned
  const [owner, slug] = id.split('/')
  const parts = name?.split(': ')
  return {
    id,
    author: parts && parts.length > 1 ? parts[0] : owner,
    name: parts && parts.length > 1 ? parts.slice(1).join(': ') : name || slug,
  }
}

export async function catalog(fetcher = fetch): Promise<Model[]> {
  const response = await fetcher(endpoint + '/models', {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error('OpenRouter model list returned HTTP ' + response.status + '.')
  const { data } = (await response.json()) as { data: { id: string; name: string }[] }
  if (!Array.isArray(data) || !data.length)
    throw new Error('OpenRouter returned an empty model catalog.')
  return data.filter((m) => modelPattern.test(m.id)).map((m) => asModel(m.id, m.name))
}

export type ResponseData = Pick<
  Prediction,
  'text' | 'seconds' | 'inputTokens' | 'outputTokens' | 'provider'
>
export type Reply = {
  http?: number
  cost: number | null
  data?: ResponseData
  error?: string
  retryAfter?: number
  transient: boolean
}

export function client(key: string, fetcher = fetch, audio = readWav) {
  if (!key.trim()) throw new Error('Set OPENROUTER_API_KEY in .env to make a live request.')
  if (protocol.api !== endpoint)
    throw new Error('Unexpected API endpoint. Refusing to send credentials.')
  return async ({ model, clip }: Pair): Promise<Reply> => {
    // Local IO or integrity failures should stop the run, never trigger retries.
    const request = {
      model: model.id,
      input_audio: { data: audio(clip).toString('base64'), format: protocol.audio.format },
      ...protocol.options,
    }
    let response: Response
    try {
      response = await fetcher(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(65000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      })
    } catch (e) {
      return {
        cost: null,
        transient: true,
        error: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network',
      }
    }
    const http = response.status
    const raw = await response.json().catch(() => null)
    const usage = raw?.usage
    const cost = nonnegative(usage?.cost) ?? null
    if (!response.ok) {
      const after = Number(response.headers.get('retry-after'))
      return {
        http,
        cost,
        error: 'HTTP ' + http,
        transient: [408, 425, 429, 500, 502, 503, 504, 524, 529].includes(http),
        retryAfter: after > 0 ? after : undefined,
      }
    }
    if (typeof raw?.text !== 'string' || raw?.error)
      return { http, cost, transient: true, error: 'missing transcript' }
    // Do not store headers, account details, untrusted errors or arbitrary metadata.
    return {
      http,
      cost,
      transient: false,
      data: {
        text: raw.text,
        seconds: nonnegative(usage?.seconds),
        inputTokens: nonnegative(usage?.input_tokens),
        outputTokens: nonnegative(usage?.output_tokens),
        provider: typeof raw.provider === 'string' ? raw.provider : undefined,
      },
    }
  }
}

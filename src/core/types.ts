export type Model = {
  id: string
  name: string
  author: string
}

export type Source = {
  platform: string
  channel: string
  url: string
  posted: string
  title: string
  views: number | null
  format: string
}

export type Clip = {
  id: string
  title: string
  category: string
  event: string
  source: string
  startMs: number
  endMs: number
  sha256: string
  reference: string | null
  review: string
  note: string
  evidence: string[]
}

export type Prediction = {
  clip: string
  model: string
  sha256: string
  text: string
  date: string
  latencyMs: number
  cost: number | null
  provider?: string
  seconds?: number
  inputTokens?: number
  outputTokens?: number
}

export type Snapshot = {
  schema: 1
  requestHash: string
  models: Model[]
  predictions: Prediction[]
}

export const duration = (clip: Clip) => (clip.endMs - clip.startMs) / 1000

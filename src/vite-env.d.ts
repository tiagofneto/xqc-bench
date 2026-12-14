declare module 'virtual:bench' {
  const data: {
    packed: import('./site/pack.ts').Packed
    peaks: Record<string, number[]>
    overview: string | null
    exchanges: Record<
      string,
      {
        source: string
        startMs: number
        endMs: number
        matchSample: number
        note: string
        samples: number[]
      }
    >
  }
  export default data
}

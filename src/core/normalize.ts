// en-verbatim-v1. Keep this table public and identical for both sides of the comparison.
const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  )
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

function cardinal(n: number): string[] {
  if (n < 20) return [small[n]]
  if (n < 100) return [tens[Math.floor(n / 10)], ...(n % 10 ? [small[n % 10]] : [])]
  const scale = n < 1000 ? 100 : 1000
  return [
    ...cardinal(Math.floor(n / scale)),
    scale === 100 ? 'hundred' : 'thousand',
    ...(n % scale ? cardinal(n % scale) : []),
  ]
}

function expand(token: string): string[] {
  if (!/^\d{1,4}$/.test(token) || (token.length > 1 && token.startsWith('0'))) return [token]
  const n = Number(token)
  if (n >= 1100 && n < 2000 && n % 100 >= 10) {
    return [...cardinal(Math.floor(n / 100)), ...cardinal(n % 100)]
  }
  return cardinal(n)
}

export function words(text: string): string[] {
  const clean = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘'ʼ]/gu, '')
    .replace(/\b(?:[a-z]\.)+[a-z]\b\.?/g, (s) => s.replaceAll('.', ''))
    .replace(/(\d)°/g, '$1 degrees ')
    .replace(/\b\d{1,3}(?:,\d{3})+\b/g, (s) => s.replaceAll(',', ''))
  return (clean.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).flatMap(expand)
}

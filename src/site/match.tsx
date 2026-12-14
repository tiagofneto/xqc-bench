import { excerpt, highlight } from '../core/search'

export function MatchedText({
  text,
  term,
  compact = false,
}: {
  text: string
  term: string
  compact?: boolean
}) {
  const match = highlight(text, term)
  if (!match) return text
  const display = compact ? excerpt(match) : match
  return (
    <>
      {display.before}
      <mark className="search-match">{display.match}</mark>
      {display.after}
    </>
  )
}

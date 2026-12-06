import type { Mode } from '../api/types'

const numbers = new Intl.NumberFormat()
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const utcDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export const formatCount = (value: number | undefined) => value === undefined ? '—' : numbers.format(value)
export const dateLabel = (value: string) => shortDate.format(new Date(value))
export const utcDateLabel = (value: string) => utcDate.format(new Date(value))
export const dateTimeLabel = (value: string | number) => fullDate.format(new Date(value))

export function formatLatency(ms: number | null | undefined) {
  if (ms == null) return '—'
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(ms < 10 ? 1 : 0)} ms`
}

export function formatBytes(size: number) {
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`
  if (size >= 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${size} B`
}

export const modeLabel: Record<Mode, string> = { semantic: 'Semantic', keyword: 'BM25 keyword', hybrid: 'Hybrid' }
export const modeDescription: Record<Mode, string> = {
  semantic: 'Finds passages with similar meaning using text embeddings.',
  keyword: 'Matches exact terms and identifiers using BM25.',
  hybrid: 'Combines semantic and keyword rankings using reciprocal rank fusion.',
}

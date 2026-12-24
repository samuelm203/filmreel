import type { Kind } from '@/lib/api'

const kinds: Record<Kind, string> = { series: 'Series', film: 'Film' }

/** Writes out what a series or film is, such as Film · 1999. */
export const formatKind = (kind: Kind, year: number | null) => [kinds[kind], year].filter(Boolean).join(' · ')

/** Writes out a duration, such as 45 min or 2 h 5 min. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && `${hours}\u00a0h`, (rest || !hours) && `${rest}\u00a0min`].filter(Boolean).join('\u00a0')
}

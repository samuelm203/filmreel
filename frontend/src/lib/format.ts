import type { Kind, Stretch } from '@/lib/api'

const kinds: Record<Kind, string> = { series: 'Series', film: 'Film' }

/** Writes out what a series or film is, such as Film · 1999. */
export const formatKind = (kind: Kind, year: number | null) => [kinds[kind], year].filter(Boolean).join(' · ')

// An ISO date without a time is read as UTC, so it must be shown as UTC too.
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })

/** Writes out an ISO date, such as 5 January 2026. Of a day that is unknown, there is only the year. */
export const formatDate = (date: string) => (date.length === 4 ? date : dateFormat.format(new Date(date)))

/** Today where the browser is, as an ISO date. */
export function today(): string {
  const now = new Date()
  const twoDigits = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`
}

/** Writes out a duration, such as 45 min or 2 h 5 min. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && `${hours}\u00a0h`, (rest || !hours) && `${rest}\u00a0min`].filter(Boolean).join('\u00a0')
}

/** Writes out the seasons of a Stretch, such as Seasons 1 to 3; null for a film and while the last one is not known. */
export function formatSeasons({ firstSeason, lastSeason }: Stretch): string | null {
  if (firstSeason === null || lastSeason === null) return null
  return firstSeason === lastSeason ? `Season ${lastSeason}` : `Seasons ${firstSeason} to ${lastSeason}`
}

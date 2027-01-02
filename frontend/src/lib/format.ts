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

/** Writes out a duration over a whole year, such as 180 hours or 45 minutes. */
export function formatHours(minutes: number): string {
  const [count, unit] = minutes < 60 ? [minutes, 'minute'] : [Math.round(minutes / 60), 'hour']
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' })

/** The name of a month from 1 to 12. */
export const formatMonth = (month: number) => monthFormat.format(Date.UTC(2000, month - 1))

/** Compares a number with that of another year, such as: 4 more than in 2025. */
export function compare(count: number, before: number, year: number): string {
  if (count === before) return `As many as in ${year}`
  return `${Math.abs(count - before)} ${count > before ? 'more' : 'fewer'} than in ${year}`
}

/** The name of a Title, also of one whose name was deleted. */
export const displayName = ({ name }: { name: string | null }) => name ?? 'Without a name'

const list = new Intl.ListFormat('en-GB')

/** Writes out the numbers of New Seasons, which follow each other, such as season 3, seasons 3 and 4 or seasons 3 to 5. */
export function formatNumbers(seasons: number[]): string {
  if (seasons.length > 2) return `seasons ${seasons[0]} to ${seasons.at(-1)}`
  return `${seasons.length === 1 ? 'season' : 'seasons'} ${list.format(seasons.map(String))}`
}

/** Writes out the seasons of a Stretch, such as Seasons 1 to 3; null for a film and if they are not known. */
export function formatSeasons({ firstSeason, lastSeason, finishedOn }: Omit<Stretch, 'startedOn'>): string | null {
  if (firstSeason === null) return null
  if (lastSeason === null) return !finishedOn && firstSeason > 1 ? `From season ${firstSeason}` : null
  return firstSeason === lastSeason ? `Season ${lastSeason}` : `Seasons ${firstSeason} to ${lastSeason}`
}

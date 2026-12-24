import type { Season } from '@/lib/api'
import { today } from '@/lib/format'

/** Whether an ISO date is known and not after today where the browser is. */
const isPast = (date: string | null) => date !== null && date <= today()

/**
 * The seasons a finished Viewing can cover: all up to the latest that has started airing. The ones before it have as well,
 * even if TMDB does not say when.
 */
export const startedSeasons = (seasons: Season[]): Season[] =>
  seasons.slice(0, seasons.findLastIndex(({ startsOn }) => isPast(startsOn)) + 1)

/**
 * The last season to suggest when finishing a Stretch that begins with [first]: the latest that has completely aired. If TMDB
 * knows that of none, it is the latest that has started, and null if none has.
 */
export function suggestedSeason(seasons: Season[], first: number): number | null {
  const started = startedSeasons(seasons).filter(({ number }) => number >= first)
  return (started.findLast(({ completeOn }) => isPast(completeOn)) ?? started.at(-1))?.number ?? null
}

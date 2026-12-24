import { ApiError, type TmdbProblem } from '@/lib/api'

const messages: Record<TmdbProblem, string> = {
  'not-set-up': 'The search is not set up. The server needs a token from TMDB, as the README explains.',
  refused: 'TMDB does not accept the token of this server.',
  busy: 'TMDB limits how often it can be asked. Try again in a minute.',
  'not-found': 'TMDB no longer has this title.',
  unavailable: 'TMDB cannot be reached right now. Try again later.',
}

/** Says why TMDB gave no answer; null if something else went wrong. */
export const tmdbProblemMessage = (error: Error): string | null =>
  error instanceof ApiError && error.problem ? messages[error.problem] : null

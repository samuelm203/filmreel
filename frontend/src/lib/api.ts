import { receivedAt, setOffline } from '@/lib/connection'

export type Kind = 'series' | 'film'

/** Status of a Title. A Viewing is only in progress or finished. */
export type Status = 'want-to-watch' | 'in-progress' | 'finished' | 'waiting'

/** Only the Owner is told more than name and poster, and only the Owner sees a Title without a name. */
export type ReelTitle = {
  id: number
  /** The one given by the Owner, or else the one from TMDB. */
  name: string | null
  hasPoster: boolean
  status?: Status
  rating?: number
  /** Whether TMDB no longer has it. */
  gone?: boolean
  ownName?: string | null
  /** The numbers of its New Seasons. */
  newSeasons?: number[]
}

/** A season of a series. The ISO dates say when it starts and when all its episodes have aired, if TMDB knows it. */
export type Season = { number: number; startsOn: string | null; completeOn: string | null; episodes: number }

/**
 * A part of a Viewing watched without a break between seasons. The ISO date of the start is null if it is unknown, the
 * finish is one or only a year, and null while in progress. A film has no seasons.
 */
export type Stretch = {
  startedOn: string | null
  finishedOn: string | null
  firstSeason: number | null
  lastSeason: number | null
}

export type Viewing = {
  id: number
  status: Extract<Status, 'in-progress' | 'finished'>
  stretches: Stretch[]
  rating?: number
  /** The Rating from before going on, to suggest when finishing. */
  ratingSetAside?: number
}

/** What the Owner enters about a Viewing. */
export type ViewingDetails = Partial<Pick<Stretch, 'startedOn' | 'finishedOn' | 'lastSeason'>> & { rating?: number | null }

/** What is wrong with the entered details, by field. */
export type FieldErrors = { q?: string; startedOn?: string; finishedOn?: string; lastSeason?: string; rating?: string; name?: string; viewings?: string }

export type Title = ReelTitle & {
  status: Status
  kind: Kind
  /** Its number at TMDB. */
  tmdbId: number
  /** When its details were fetched from TMDB; null if they were deleted, because they could not be refreshed for 180 days. */
  refreshedAt: string | null
  year: number | null
  /** In the words of TMDB. */
  tmdbStatus: string | null
  /** Whether a series has more to come; null for a film or if TMDB does not say. */
  goesOn: boolean | null
  /** Minutes, of a film only. */
  runtime: number | null
  seasons: Season[]
  newSeasons: number[]
}

/** A series or film as the search finds it. The poster is a name the server knows, not an address. */
export type SearchResult = {
  kind: Kind
  tmdbId: number
  name: string
  year: number | null
  poster: string | null
  /** The Title, if this is on the reel already. */
  titleId: number | null
}

/** Why TMDB gave no answer. */
export type TmdbProblem = 'not-set-up' | 'refused' | 'busy' | 'not-found' | 'unavailable'

type ErrorBody = { errors?: FieldErrors; problem?: TmdbProblem; titleId?: number }

export class ApiError extends Error {
  readonly status: number
  /** Seconds to wait before trying again, if the server asked for that. */
  readonly retryAfter: number | null
  readonly fieldErrors: FieldErrors
  readonly problem: TmdbProblem | null
  /** The Title that is on the reel already. */
  readonly titleId: number | null

  constructor(response: Response, body: ErrorBody) {
    super(`Request failed with status ${response.status}`)
    this.status = response.status
    this.retryAfter = Number(response.headers.get('Retry-After')) || null
    this.fieldErrors = body.errors ?? {}
    this.problem = body.problem ?? null
    this.titleId = body.titleId ?? null
  }
}

const saveListeners = new Set<() => void>()

/** Calls the listener after every change that the server has saved. */
export const onSaved = (listener: () => void) => saveListeners.add(listener)

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init).catch((error: unknown) => {
    // Only the installed app has a service worker. Elsewhere there is nothing to show without a connection.
    if (!(error instanceof DOMException && error.name === 'AbortError') && navigator.serviceWorker?.controller) setOffline(true)
    throw error
  })
  if (receivedAt(response) !== null) setOffline(true)
  if (!response.ok) throw new ApiError(response, await response.json().catch(() => ({})))
  if (init?.method) for (const listener of saveListeners) listener()
  return response
}

async function removed(path: string): Promise<void> {
  try {
    await request(path, { method: 'DELETE' })
  } catch (error) {
    // It was removed elsewhere already, which is what we want.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

function withJson(method: string, body: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export const getSession = async (): Promise<{ owner: boolean }> => (await request('/session')).json()

export const login = (password: string) => request('/login', withJson('POST', { password }))

export const logout = () => request('/logout', { method: 'POST' })

export async function getReel(): Promise<ReelTitle[]> {
  const body: { titles: ReelTitle[] } = await (await request('/reel')).json()
  return body.titles
}

/** Only the Owner may ask for it. */
export const getTitle = async (id: string): Promise<Title> => (await request(`/titles/${encodeURIComponent(id)}`)).json()

/** Fetches everything about it from TMDB. The poster may fail without the rest. */
export const addTitle = async ({ kind, tmdbId }: SearchResult): Promise<{ id: number; posterFailed: boolean }> =>
  (await request('/titles', withJson('POST', { kind, tmdbId }))).json()

/** One of many Titles added in a row. Without a finish, the Title becomes Want to Watch. */
export type NewEntry = Pick<SearchResult, 'kind' | 'tmdbId'> &
  Pick<ViewingDetails, 'finishedOn' | 'lastSeason' | 'rating'> & {
    /** Whether the Owner was told that the Title is on the reel, and so wants another Viewing of it. */
    isRepeat: boolean
  }

/** By the key the server knows an entry that it has saved already. */
export async function saveEntry(entry: NewEntry, key: string): Promise<{ titleId: number | null; posterFailed: boolean }> {
  const init = withJson('POST', entry)
  return (await request('/entries', { ...init, headers: { ...init.headers, 'Entry-Key': key } })).json()
}

export const removeTitle = (id: number) => removed(`/titles/${id}`)

/** Fetches everything about it from TMDB again. The poster may fail without the rest. */
export const refreshTitle = async (id: number): Promise<{ posterFailed: boolean }> =>
  (await request(`/titles/${id}/refresh`, { method: 'POST' })).json()

/** Gives a Title a name of the Owner's, or with null the one from TMDB again. */
export const renameTitle = (id: number, name: string | null) =>
  request(`/titles/${id}/name`, name === null ? { method: 'DELETE' } : withJson('PUT', { name }))

export async function getViewings(titleId: string): Promise<Viewing[]> {
  const body: { viewings: Viewing[] } = await (await request(`/titles/${encodeURIComponent(titleId)}/viewings`)).json()
  return body.viewings
}

export const startViewing = (titleId: number, startedOn: string) =>
  request(`/titles/${titleId}/viewings`, withJson('POST', { startedOn }))

/** Goes on with the latest finished Viewing of a series that has a New Season. */
export const goOn = (titleId: number, startedOn: string) =>
  request(`/titles/${titleId}/stretches`, withJson('POST', { startedOn }))

/** Gives up going on. The Viewing is finished as before. */
export const stopGoingOn = (viewingId: number) => request(`/viewings/${viewingId}/going-on`, { method: 'DELETE' })

/** Records a Viewing that is finished already. */
export const recordViewing = (titleId: number, details: ViewingDetails) =>
  request(`/titles/${titleId}/past-viewings`, withJson('POST', details))

export const finishViewing = (id: number, details: ViewingDetails) => request(`/viewings/${id}/finish`, withJson('POST', details))

/** Corrects a Stretch by its place in the Viewing, counted from 1. */
export const correctStretch = (viewingId: number, number: number, details: ViewingDetails) =>
  request(`/viewings/${viewingId}/stretches/${number}`, withJson('PUT', details))

export const rateViewing = (id: number, rating: number | null) =>
  request(`/viewings/${id}/rating`, rating === null ? { method: 'DELETE' } : withJson('PUT', { rating }))

export const deleteViewing = (id: number) => request(`/viewings/${id}`, { method: 'DELETE' })

export async function searchTitles(text: string, signal: AbortSignal): Promise<SearchResult[]> {
  const body: { results: SearchResult[] } = await (await request(`/search?${new URLSearchParams({ q: text })}`, { signal })).json()
  return body.results
}

/** The seasons of a series that the search has found. */
export async function getSeasons(tmdbId: number): Promise<Season[]> {
  const body: { seasons: Season[] } = await (await request(`/search/series/${tmdbId}/seasons`)).json()
  return body.seasons
}

/** What was finished in a year. The minutes are estimated, and incomplete if something about them is unknown. */
export type YearTotals = { year: number; series: number; films: number; minutes: number; incomplete: boolean }

export type Statistics = {
  /** Newest first; only years in which something was finished. */
  years: YearTotals[]
  /** How many finished Titles are missing from the minutes altogether. */
  leftOut: number
  /** How many finished Titles are in the minutes with only a part of what was watched. */
  partlyLeftOut: number
}

export const getStatistics = async (): Promise<Statistics> => (await request('/statistics')).json()

/** Which years have a review, newest first, and which one to point out around New Year. */
export type Years = { years: number[]; current: number | null }

export const getYears = async (): Promise<Years> => (await request('/years')).json()

/** The seasons are null for a film and if they are not known. */
export type TitleInReview = Pick<ReelTitle, 'id' | 'name' | 'hasPoster'> &
  Pick<Stretch, 'firstSeason' | 'lastSeason'> & { rating: number | null }

/** What there is to tell about a year. Null or empty is what there is nothing to tell about. */
export type YearInReview = YearTotals & {
  /** Whether the year is not over yet. */
  soFar: boolean
  /** What the year before had. */
  before: { series: number; films: number } | null
  goals: { kind: Kind; viewings: number }[]
  favourites: TitleInReview[]
  longestFilm: { name: string | null; minutes: number } | null
  longestSeries: { name: string | null; minutes: number } | null
  busiestMonth: { month: number; titles: number } | null
  /** In the order of the calendar. The month is null for what was finished on an unknown day. */
  months: { month: number | null; titles: TitleInReview[] }[]
}

export const getYear = async (year: string): Promise<YearInReview> => (await request(`/years/${encodeURIComponent(year)}`)).json()

/** A Yearly Goal with what became of it. */
export type Goal = {
  year: number
  kind: Kind
  /** How many to finish. */
  viewings: number
  finished: number
  /** How many the Owner is ahead of an even pace, or behind it if negative. Null for any year but the current one. */
  ahead: number | null
}

/** The current year is that of the server, which the goals go by. */
export type Goals = { thisYear: number; goals: Goal[] }

export const getGoals = async (): Promise<Goals> => (await request('/goals')).json()

export const setGoal = (year: number, kind: Kind, viewings: number | null) =>
  request(`/goals/${year}/${kind}`, withJson('PUT', { viewings }))

export const removeGoal = (year: number, kind: Kind) => removed(`/goals/${year}/${kind}`)

export const searchPosterUrl = (poster: string) => `/api/search/posters/${encodeURIComponent(poster)}`

export const posterUrl = (titleId: number) => `/api/titles/${titleId}/poster`

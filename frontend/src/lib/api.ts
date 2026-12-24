export type Kind = 'series' | 'film'

/** What everyone sees of a Title. */
export type ReelTitle = { id: number; name: string; hasPoster: boolean }

/** A season of a series. The date is the ISO date on which it starts, if TMDB knows it. */
export type Season = { number: number; airDate: string | null; episodes: number }

export type Title = ReelTitle & {
  kind: Kind
  year: number | null
  /** In the words of TMDB. */
  status: string | null
  /** Whether a series has more to come; null for a film or if TMDB does not say. */
  goesOn: boolean | null
  /** Minutes, of a film only. */
  runtime: number | null
  seasons: Season[]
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

type ErrorBody = { errors?: { q?: string }; problem?: TmdbProblem }

export class ApiError extends Error {
  readonly status: number
  /** Seconds to wait before trying again, if the server asked for that. */
  readonly retryAfter: number | null
  /** What is wrong with the entered details, by field. */
  readonly fieldErrors: { q?: string }
  readonly problem: TmdbProblem | null

  constructor(response: Response, body: ErrorBody) {
    super(`Request failed with status ${response.status}`)
    this.status = response.status
    this.retryAfter = Number(response.headers.get('Retry-After')) || null
    this.fieldErrors = body.errors ?? {}
    this.problem = body.problem ?? null
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new ApiError(response, await response.json().catch(() => ({})))
  return response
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

export const removeTitle = (id: number) => request(`/titles/${id}`, { method: 'DELETE' })

export async function searchTitles(text: string, signal: AbortSignal): Promise<SearchResult[]> {
  const body: { results: SearchResult[] } = await (await request(`/search?${new URLSearchParams({ q: text })}`, { signal })).json()
  return body.results
}

export const searchPosterUrl = (poster: string) => `/api/search/posters/${encodeURIComponent(poster)}`

export const posterUrl = (titleId: number) => `/api/titles/${titleId}/poster`

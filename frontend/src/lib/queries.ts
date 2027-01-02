import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, getGoals, getReel, getSession, getStatistics, getTitle, getViewings, getYear, getYears, searchTitles } from '@/lib/api'

/** Tries once more, unless the server has understood the request and refused it. */
const retry = (failures: number, error: Error) => failures < 1 && !(error instanceof ApiError && error.status < 500)

export const reelQuery = queryOptions({ queryKey: ['reel'], queryFn: getReel })

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: getSession })

export const titleQuery = (id: string) => queryOptions({ queryKey: ['title', id], queryFn: () => getTitle(id), retry })

/** Its key lies below the Title's, so whatever refreshes or drops the Title does the same to its Viewings. */
export const viewingsQuery = (titleId: string) =>
  queryOptions({ queryKey: [...titleQuery(titleId).queryKey, 'viewings'], queryFn: () => getViewings(titleId), retry })

/** The key of every search. They say what is on the reel, so they are out of date once that changes. */
export const searchesKey = ['search']

/** What TMDB knows about a name. */
export const searchQuery = (text: string) =>
  queryOptions({
    queryKey: [...searchesKey, text],
    queryFn: ({ signal }) => searchTitles(text, signal),
    enabled: text !== '',
    // The answer already says what is wrong with TMDB.
    retry: false,
    staleTime: Infinity,
  })

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401

export const useIsOwner = () => useQuery(sessionQuery).data?.owner ?? false

export const goalsQuery = queryOptions({ queryKey: ['goals'], queryFn: getGoals, retry })

/** The Yearly Goals, for use in what only the Owner sees. */
export function useGoals() {
  const queryClient = useQueryClient()
  const isOwner = useIsOwner()
  return useQuery({
    ...goalsQuery,
    // Logging out drops the session first, and must not ask for them again.
    enabled: () => isOwner && (queryClient.getQueryData(sessionQuery.queryKey)?.owner ?? false),
  })
}

export const statisticsQuery = queryOptions({
  queryKey: ['statistics'],
  queryFn: getStatistics,
  // Follows from the Titles and their Viewings, so it is loaded anew each time.
  gcTime: 0,
  retry,
})

export const yearsQuery = queryOptions({ queryKey: ['years'], queryFn: getYears, retry })

/** The years that have a review, for use in what only the Owner sees. */
export function useYears() {
  const queryClient = useQueryClient()
  const isOwner = useIsOwner()
  return useQuery({
    ...yearsQuery,
    // As above, logging out must not ask for them again.
    enabled: () => isOwner && (queryClient.getQueryData(sessionQuery.queryKey)?.owner ?? false),
  })
}

export const yearQuery = (year: string) =>
  queryOptions({
    queryKey: ['year', year],
    queryFn: () => getYear(year),
    // Loaded anew each time it is opened.
    gcTime: 0,
    retry,
  })

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'
import { reelQuery, titleQuery } from '@/lib/queries'

/** Saves a change to a Title or its Viewings and refreshes everything that shows it before calling [onDone]. */
export function useTitleMutation<T = void, R = unknown>(
  titleId: number,
  save: (input: T) => Promise<R>,
  onDone?: () => void,
  scope?: string,
) {
  const queryClient = useQueryClient()
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: titleQuery(String(titleId)).queryKey }),
      queryClient.invalidateQueries({ queryKey: reelQuery.queryKey }),
    ])
  return useMutation({
    mutationFn: save,
    // Mutations of the same scope wait for each other.
    scope: scope ? { id: scope } : undefined,
    onSuccess: async () => {
      await refresh()
      onDone?.()
    },
    // The server may have refused because something was changed elsewhere in the meantime.
    onError: (error) => {
      if (error instanceof ApiError) void refresh()
    },
  })
}

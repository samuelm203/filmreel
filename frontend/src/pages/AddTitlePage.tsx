import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { OwnerPage } from '@/components/OwnerPage'
import { PageHeading } from '@/components/Page'
import { TitleSearch } from '@/components/TitleSearch'
import { Button } from '@/components/ui/button'
import { addTitle, ApiError, type SearchResult } from '@/lib/api'
import { reelQuery, searchesKey } from '@/lib/queries'
import { tmdbProblemMessage } from '@/lib/tmdb'

export function AddTitlePage() {
  return (
    <OwnerPage>
      <AddTitle />
    </OwnerPage>
  )
}

function AddTitle() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: reelQuery.queryKey }),
      queryClient.invalidateQueries({ queryKey: searchesKey }),
    ])
  const mutation = useMutation({
    mutationFn: addTitle,
    onSuccess: () => void refresh(),
    // It may have been added elsewhere, which the results then say.
    onError: (error) => (isPresent(error) ? refresh() : undefined),
  })

  function add(result: SearchResult) {
    mutation.mutate(result, {
      // Not called once the page was left, so nobody is taken away from another one.
      onSuccess: ({ id, posterFailed }) => navigate(`/titles/${id}`, { state: { posterFailed } }),
    })
  }

  return (
    <>
      <PageHeading>Add a title</PageHeading>
      <p data-pond="calm" className="on-water mt-4 w-max max-w-full">
        Filling the reel?{' '}
        <Link to="/titles/new/many" className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4">
          Add many titles in a row
        </Link>
      </p>
      <div className="max-w-2xl">
        <TitleSearch>
          {(result) => {
            if (result.titleId !== null) {
              return (
                <Button variant="outline" size="sm" asChild>
                  <Link to={`/titles/${result.titleId}`} aria-label={`${result.name} is on the reel, open it`}>
                    On the reel
                  </Link>
                </Button>
              )
            }
            const isMine = mutation.variables === result
            return (
              <>
                <Button
                  size="sm"
                  aria-label={`Add ${result.name}`}
                  busy={mutation.isPending}
                  onClick={() => add(result)}
                >
                  {isMine && mutation.isPending ? 'Adding…' : 'Add'}
                </Button>
                {isMine && mutation.isError && (
                  <p role="alert" className="problem basis-full">
                    {errorMessage(mutation.error)}
                  </p>
                )}
              </>
            )
          }}
        </TitleSearch>
      </div>
    </>
  )
}

const isPresent = (error: Error) => error instanceof ApiError && error.status === 409

function errorMessage(error: Error): string {
  if (isPresent(error)) return 'This title is on the reel already.'
  if (error instanceof ApiError && error.status === 401) return 'Your session has ended. Log in again in another tab, then add it.'
  return tmdbProblemMessage(error) ?? 'Adding the title failed. Check your connection and try again.'
}

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { OwnerPage } from '@/components/OwnerPage'
import { GoOn } from '@/components/GoOn'
import { OwnName } from '@/components/OwnName'
import { Notice } from '@/components/Page'
import { Poster } from '@/components/Poster'
import { Stars } from '@/components/Rating'
import { StatusLabel } from '@/components/StatusLabel'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Viewings } from '@/components/Viewings'
import { ApiError, refreshTitle, removeTitle, type Season, type Title } from '@/lib/api'
import { displayName, formatDate, formatKind, formatMinutes, formatNumbers } from '@/lib/format'
import { useHeading } from '@/lib/heading'
import { isNotFound, isUnauthorized, reelQuery, searchesKey, titleQuery } from '@/lib/queries'
import { useTitleMutation } from '@/lib/title-mutation'
import { tmdbProblemMessage } from '@/lib/tmdb'

export function TitlePage() {
  const { id = '' } = useParams()
  return (
    <OwnerPage>
      <LoadedTitle id={id} />
    </OwnerPage>
  )
}

function LoadedTitle({ id }: { id: string }) {
  const title = useQuery(titleQuery(id))
  // A Title removed elsewhere may still be cached.
  if (title.data && !isNotFound(title.error)) return <TitleView key={title.data.id} title={title.data} />
  return title.isError && <TitleNotice error={title.error} retry={() => title.refetch()} />
}

function TitleNotice({ error, retry }: { error: Error; retry: () => void }) {
  if (isNotFound(error)) {
    return (
      <Notice title="This title is not on the reel">
        <Button variant="outline" asChild>
          <Link to="/">Back to the reel</Link>
        </Button>
      </Notice>
    )
  }
  if (isUnauthorized(error)) {
    return (
      <Notice title="Your session has ended">
        <Button variant="outline" asChild>
          <Link to="/login">Log in</Link>
        </Button>
      </Notice>
    )
  }
  return (
    <Notice title="The title could not be loaded">
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </Notice>
  )
}

function TitleView({ title }: { title: Title }) {
  const { state } = useLocation()
  const heading = useHeading(displayName(title))
  const viewings = useRef<HTMLDivElement>(null)
  const refreshing = useTitleMutation(title.id, () => refreshTitle(title.id))
  return (
    <article>
      <div className="mt-8 grid items-end gap-x-[clamp(1.5rem,5vw,5rem)] gap-y-8 sm:grid-cols-[minmax(8rem,17.5rem)_1fr]">
        <div data-pond="name" className="w-40 sm:w-full">
          <Poster id={title.id} name={title.name} hasPoster={title.hasPoster} />
        </div>
        <div data-pond="calm" className="on-water min-w-0">
          <h1 ref={heading} tabIndex={-1} className="outline-none text-[clamp(3rem,15vw,4.5rem)] leading-[0.84] text-balance wrap-anywhere sm:text-[clamp(3.5rem,8.4vw,8rem)]">
            {displayName(title)}
          </h1>
          <p className="mt-5 text-lg">{formatKind(title.kind, title.year)}</p>
          {title.runtime && <p className="mt-1">{formatMinutes(title.runtime)}</p>}
          {title.goesOn !== null && <p className="mt-1">{outlook(title)}</p>}
          <div className="mt-3 grid gap-2">
            <StatusLabel status={title.status} />
            {title.rating && <Stars rating={title.rating} />}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => !refreshing.isPending && refreshing.mutate()}>
              {refreshing.isPending ? 'Refreshing…' : 'Refresh'}
            </Button>
            <RemoveButton title={title} />
          </div>
          <p role="status" className="mt-3 text-sm">
            {refreshing.isError ? refreshError(refreshing.error) : refreshed(title, refreshing.data)}
          </p>
          {/* The page for adding the Title says so when it opens this one. */}
          {!title.hasPoster && state?.posterFailed && (
            <p role="alert" className="mt-5">
              The title was added, but its poster could not be fetched.
            </p>
          )}
        </div>
      </div>
      <OwnName title={title} />
      {title.newSeasons.length > 0 && (
        <section aria-labelledby="new-season" data-pond="calm" className="surface-soft mt-14 max-w-2xl p-5 sm:p-7">
          <h2 id="new-season" className="text-[clamp(2.5rem,4.4vw,4.25rem)]">
            {title.newSeasons.length === 1 ? 'New season' : 'New seasons'}
          </h2>
          <p className="mt-4 mb-4">
            You have not watched <strong>{formatNumbers(title.newSeasons)}</strong> yet. Going on continues your latest viewing.
          </p>
          <GoOn titleId={title.id} name={displayName(title)} newSeasons={title.newSeasons} fallback={viewings} />
        </section>
      )}
      <div ref={viewings} tabIndex={-1} className="mt-14 outline-none">
        <Viewings title={title} />
      </div>
      {/* Without a refresh, nothing is known about them. */}
      {title.kind === 'series' && title.refreshedAt && <Seasons seasons={title.seasons} />}
    </article>
  )
}

/** When the details were fetched, and whether that was just now. */
function refreshed({ refreshedAt }: Title, answer?: { posterFailed: boolean }): string {
  if (answer) return answer.posterFailed ? 'Refreshed, but the poster could not be fetched.' : 'Refreshed just now.'
  return refreshedAt ? `Refreshed on ${formatDate(refreshedAt)}.` : 'The details are deleted.'
}

function refreshError(error: Error): string {
  if (isUnauthorized(error)) return 'Your session has ended. Log in again in another tab, then try again.'
  return tmdbProblemMessage(error) ?? 'Refreshing failed. Check your connection and try again.'
}

/** Whether a series goes on. */
function outlook({ goesOn, tmdbStatus }: Title): string {
  if (goesOn) return 'The series goes on.'
  return tmdbStatus === 'Canceled' ? 'The series was cancelled.' : 'The series has ended.'
}

function Seasons({ seasons }: { seasons: Season[] }) {
  return (
    <section data-pond="calm" className="surface-pale mt-10 max-w-2xl p-5 sm:p-7">
      <h2 className="text-[clamp(2.5rem,4.4vw,4.25rem)]">Seasons</h2>
      {seasons.length === 0 ? (
        <p className="mt-5">TMDB lists no seasons yet.</p>
      ) : (
        <ul className="mt-5 grid gap-y-1.5">
          {seasons.map(({ number, startsOn, episodes }) => (
            <li key={number} className="flex flex-wrap gap-x-4 sm:gap-x-6">
              <span className="min-w-20">Season {number}</span>
              <span className="min-w-9">{startsOn?.slice(0, 4)}</span>
              <span>{episodes === 1 ? '1 episode' : `${episodes} episodes`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function RemoveButton({ title }: { title: Title }) {
  const belongings = new Intl.ListFormat('en-GB').format([
    'The title',
    'its details',
    ...(title.hasPoster ? ['its poster'] : []),
    ...(title.status === 'want-to-watch' ? [] : ['all its viewings with their ratings']),
  ])
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => removeTitle(title.id),
    onSuccess: async () => {
      void queryClient.invalidateQueries({ queryKey: searchesKey })
      await queryClient.invalidateQueries({ queryKey: reelQuery.queryKey })
    },
  })

  const remove = () =>
    mutation.mutate(undefined, {
      // Not called once the page was left.
      onSuccess: async () => {
        await navigate('/', { replace: true })
        queryClient.removeQueries({ queryKey: titleQuery(String(title.id)).queryKey })
      },
    })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // It stays open while removing, or nobody would learn that it failed.
        if (mutation.isPending) return
        setOpen(next)
        mutation.reset()
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline">Remove</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Remove “{displayName(title)}”?</AlertDialogTitle>
          <AlertDialogDescription>{belongings} are deleted for good.</AlertDialogDescription>
          {mutation.isError && (
            <p role="alert" className="problem">
              {mutation.error instanceof ApiError && mutation.error.status === 401
                ? 'Your session has ended. Log in again to remove the title.'
                : 'Removing the title failed. Try again.'}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel aria-disabled={mutation.isPending}>Keep title</AlertDialogCancel>
          <Button busy={mutation.isPending} onClick={remove}>
            Remove title
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

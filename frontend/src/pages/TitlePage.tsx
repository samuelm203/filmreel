import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { OnlineButton } from '@/components/OnlineButton'
import { OwnerPage } from '@/components/OwnerPage'
import { Back } from '@/components/Back'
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
        <p>Gone, like summertime.</p>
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
  // Its size depends on the longest word, which has to fit.
  const longestWord = Math.max(...displayName(title).split(/[\s-]+/).map((word) => word.length))
  return (
    <article>
      <div className="grid min-[20rem]:grid-cols-[42fr_58fr] sm:grid-cols-[34fr_42fr_24fr]">
        <div data-block className="surface-deep block-space flex flex-col justify-center sm:row-span-2">
          <Poster id={title.id} name={title.name} hasPoster={title.hasPoster} className="max-w-[28rem]" />
        </div>
        <div data-block className="surface-soft block-space flex min-w-0 flex-col justify-between gap-6 sm:col-span-2">
          <div className="@container">
            <h1
              ref={heading}
              tabIndex={-1}
              style={{ fontSize: `clamp(1.25rem, ${140 / Math.max(longestWord, 8)}cqi, 4.5rem)` }}
              className="leading-none font-extrabold tracking-[-0.09em] text-balance wrap-anywhere outline-none [font-stretch:112%]"
            >
              {displayName(title)}
            </h1>
          </div>
          <div className="grid gap-2">
            <StatusLabel status={title.status} />
            {title.rating && <Stars rating={title.rating} />}
          </div>
          <div>
            <div className="flex flex-wrap gap-2.5">
              <OnlineButton variant="outline" onClick={() => !refreshing.isPending && refreshing.mutate()}>
                {refreshing.isPending ? 'Refreshing…' : 'Refresh'}
              </OnlineButton>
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
        <div data-block className="surface-pale block-space grid min-w-0 content-start gap-2">
          <p>{formatKind(title.kind, title.year)}</p>
          {title.runtime && <p>{formatMinutes(title.runtime)}</p>}
          {title.goesOn !== null && <p>{outlook(title)}</p>}
        </div>
        <Back label="Back to the reel" />
      </div>
      <OwnName title={title} />
      {title.newSeasons.length > 0 && (
        <section aria-labelledby="new-season" data-block className="surface-soft block-space">
          <h2 id="new-season" className="lead-text">
            {title.newSeasons.length === 1 ? 'New season' : 'New seasons'}
          </h2>
          <p className="mt-4 mb-4">
            You have not watched <strong>{formatNumbers(title.newSeasons)}</strong> yet. Going on continues your latest viewing.
          </p>
          <GoOn titleId={title.id} name={displayName(title)} newSeasons={title.newSeasons} fallback={viewings} />
        </section>
      )}
      <div ref={viewings} tabIndex={-1} className="outline-none">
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
    <section data-block className="surface-pale block-space">
      <h2 className="lead-text">Seasons</h2>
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
        <OnlineButton variant="outline">Remove</OnlineButton>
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
          <OnlineButton busy={mutation.isPending} onClick={remove}>
            Remove title
          </OnlineButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

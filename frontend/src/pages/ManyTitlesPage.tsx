import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FinishedOnField } from '@/components/FinishedOnField'
import { LastSeasonField } from '@/components/LastSeasonField'
import { OwnerPage } from '@/components/OwnerPage'
import { PageHeading } from '@/components/Page'
import { RatingInput } from '@/components/Rating'
import { Thumbnail, TitleSearch } from '@/components/TitleSearch'
import { Button } from '@/components/ui/button'
import { ApiError, getSeasons, saveEntry, type FieldErrors, type SearchResult } from '@/lib/api'
import {
  addEntry,
  changeEntry,
  currentEntries,
  isAlready,
  isSameTitle,
  removeEntry,
  toEntry,
  useEntries,
  type Entry,
} from '@/lib/entries'
import { formatKind } from '@/lib/format'
import { reelQuery, searchesKey } from '@/lib/queries'
import { suggestedSeason } from '@/lib/seasons'
import { tmdbProblemMessage } from '@/lib/tmdb'

/** Collects one Title after another and adds them all at once. */
export function ManyTitlesPage() {
  return (
    <OwnerPage>
      <ManyTitles />
    </OwnerPage>
  )
}

function ManyTitles() {
  const entries = useEntries()
  const [message, setMessage] = useState('')
  // Each choice starts the search anew, with the focus on it.
  const [searches, setSearches] = useState(0)
  const list = useRef<HTMLFormElement>(null)
  const { save, saving, problem, forgetProblem } = useSaveEntries(setMessage)

  function choose(result: SearchResult) {
    const entry = toEntry(result)
    addEntry(entry)
    setSearches(searches + 1)
    forgetProblem()
    setMessage(`“${result.name}” is on your list.`)
    if (entry.kind === 'series') void loadSeasons(entry)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // A half-typed date looks empty, which would silently turn a finished Title into Want to Watch.
    const incomplete = entries.filter(({ key }) => {
      const input = list.current?.elements.namedItem(finishedId(key))
      return input instanceof HTMLInputElement && input.validity.badInput
    })
    save(incomplete.map(({ key }) => key))
  }

  return (
    <>
      <PageHeading>Add many titles</PageHeading>
      <div className="max-w-3xl">
        <TitleSearch key={searches}>
          {(result) => (
            <Button size="sm" aria-label={`Add ${result.name} to the list`} onClick={() => choose(result)}>
              {entries.some((entry) => isSameTitle(entry, result)) ? 'Add again' : 'Add to list'}
            </Button>
          )}
        </TitleSearch>
        <div data-pond="calm" className="on-water mt-7 w-max max-w-full">
          <p role="status" className="wrap-anywhere">
            {message || (entries.length === 0 && 'Search for series and films, and they are collected here until you save them.')}
          </p>
          {entries.length === 0 && message && (
            <p className="mt-2">
              <Link to="/" className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4">
                Look at the reel
              </Link>
            </p>
          )}
        </div>
        {entries.length > 0 && (
          <form ref={list} onSubmit={submit} noValidate data-pond="calm" className="surface-pale mt-7 p-5 sm:p-7">
            <h2 className="text-5xl">Your list</h2>
            <p className="mt-3">Titles without a date or year become want to watch.</p>
            <ul className="mt-4 divide-y-2 divide-current/35">
              {entries.map((entry) => (
                <EntryRow
                  key={entry.key}
                  entry={entry}
                  already={isAlready(entry, entries)}
                  isSaving={saving !== null}
                  onRemove={() => {
                    removeEntry(entry.key)
                    setMessage(`“${entry.name}” is off your list.`)
                    list.current?.querySelector<HTMLElement>('[type=submit]')?.focus()
                  }}
                />
              ))}
            </ul>
            <div className="mt-5 grid justify-items-start gap-4">
              {problem && (
                <p role="alert" className="problem">
                  {problem}
                </p>
              )}
              <Button type="submit" disabled={saving !== null || entries.some(isLoading)}>
                {saving ?? 'Save the list'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </>
  )
}

const finishedId = (key: string) => `finished-${key}`

/** Whether the entry has to wait for its seasons. Without a finish, it does not need them. */
const isLoading = ({ lookup, finishedOn }: Entry) => lookup === 'searching' && finishedOn.text !== ''

/** Loads what the Owner can choose from as the last season, and suggests one unless that is chosen already. */
async function loadSeasons({ key, tmdbId, lastSeason }: Entry) {
  changeEntry(key, { lookup: 'searching' })
  try {
    const seasons = await getSeasons(tmdbId)
    changeEntry(key, { seasons, lookup: null, lastSeason: lastSeason ?? suggestedSeason(seasons, 1) })
  } catch {
    changeEntry(key, { seasons: null, lookup: 'failed' })
  }
}

type EntryRowProps = {
  entry: Entry
  already: ReturnType<typeof isAlready>
  isSaving: boolean
  onRemove: () => void
}

function EntryRow({ entry, already, isSaving, onRemove }: EntryRowProps) {
  const { key, kind, name, year, poster, titleId, finishedOn, seasons, lookup, lastSeason, rating, isUnsure, problem, errors } = entry
  // The server may have it already, and would not take another version of it.
  const disabled = isSaving || isUnsure
  const change = (changes: Partial<Entry>) => changeEntry(key, { ...changes, problem: null, errors: {} })
  return (
    // On narrow screens the stars need the room below the poster as well.
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 min-[400px]:grid-rows-[auto_1fr]">
      <div className="flex min-[400px]:row-span-2">
        <Thumbnail poster={poster} />
      </div>
      <div className="wrap-anywhere">
        <h3 className="text-3xl">{name}</h3>
        <p className="text-sm">{formatKind(kind, year)}</p>
      </div>
      <div className="col-span-2 grid grid-cols-1 gap-3 min-[400px]:col-span-1">
        {already && !isUnsure && (
          <p className="border-l-[12px] pl-3 text-sm">
            {titleId === null ? (
              'On your list already'
            ) : (
              <Link to={`/titles/${titleId}`} target="_blank" className="underline underline-offset-4">
                On the reel already
              </Link>
            )}
            . {finishedOn.text ? 'This adds another viewing.' : 'It cannot be added again without a date or year.'}
          </p>
        )}
        <FinishedOnField
          id={finishedId(key)}
          value={finishedOn}
          optional={!already}
          mayBeYear
          disabled={disabled}
          error={errors.finishedOn}
          onChange={(value) => change({ finishedOn: value })}
        />
        {kind === 'series' && finishedOn.text && seasons && (
          <LastSeasonField
            id={`season-${key}`}
            seasons={seasons}
            first={1}
            value={lastSeason}
            disabled={disabled}
            error={errors.lastSeason}
            onChange={(value) => change({ lastSeason: value })}
          />
        )}
        {isLoading(entry) && <p className="text-sm">Loading the seasons…</p>}
        {lookup === 'failed' && finishedOn.text && (
          <div className="grid justify-items-start gap-3">
            <p role="alert" className="problem">
              The seasons could not be loaded. Without them, a finished series cannot be saved.
            </p>
            <Button type="button" size="sm" variant="outline" disabled={isSaving} onClick={() => loadSeasons(entry)}>
              Load the seasons again
            </Button>
          </div>
        )}
        {finishedOn.text && (
          <RatingInput
            name={`rating-${key}`}
            context={`of ${name}`}
            rating={rating}
            disabled={disabled}
            onChange={(value) => change({ rating: value })}
          />
        )}
        {isUnsure && !isSaving && (
          <p className="problem">No answer came, so this may be saved already. Save again to find out, which does not add it twice.</p>
        )}
        {problem && (
          <p role="alert" className="problem">
            {problem}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="justify-self-start"
          disabled={isSaving}
          aria-label={`Remove ${name} from the list`}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
    </li>
  )
}

/** Saves entries one after another, oldest first. What was saved leaves the list, and the rest stays with what went wrong. */
function useSaveEntries(report: (message: string) => void) {
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: async (incomplete: string[]) => {
      const keys = currentEntries().map(({ key }) => key).reverse()
      const saved = { titles: 0, viewings: 0, withoutPoster: 0 }
      let left = 0
      report('')
      try {
        for (const [index, key] of keys.entries()) {
          setSaving(`Saving ${index + 1} of ${keys.length}`)
          // It may have changed because of an earlier one, or be gone after logging out in another tab.
          const entry = currentEntries().find((candidate) => candidate.key === key)
          if (!entry) continue
          const obstacle = incomplete.includes(key) ? incompleteDate : obstacleOf(entry)
          if (obstacle) {
            changeEntry(key, { problem: null, errors: obstacle })
            left++
          } else if (await saveOne(entry, saved)) removeEntry(key)
          else left++
        }
      } finally {
        setSaving(null)
        if (saved.titles + saved.viewings > 0) report(savedMessage(saved))
        void queryClient.invalidateQueries({ queryKey: reelQuery.queryKey })
        void queryClient.invalidateQueries({ queryKey: searchesKey })
        void queryClient.invalidateQueries({ queryKey: ['title'] })
      }
      if (left > 0) throw new Error('Some entries are left.')
    },
  })
  return {
    save: (incomplete: string[]) => !mutation.isPending && mutation.mutate(incomplete),
    /** What to say while it is saving. */
    saving,
    problem: mutation.isError ? generalProblem(mutation.error) : null,
    forgetProblem: () => !mutation.isPending && mutation.reset(),
  }
}

type Saved = { titles: number; viewings: number; withoutPoster: number }

const incompleteDate: FieldErrors = { finishedOn: 'Enter a complete date, or leave it empty.' }

/** Why an entry cannot be sent, by field; null if it can. One that may be saved already is sent in any case. */
function obstacleOf(entry: Entry): FieldErrors | null {
  if (entry.isUnsure) return null
  if (!entry.finishedOn.text) {
    return isAlready(entry, currentEntries()) ? { finishedOn: 'Enter when you finished it, or remove it from the list.' } : null
  }
  // The entry already says that they could not be loaded.
  return entry.kind === 'series' && !entry.seasons ? {} : null
}

/** Returns whether the entry was saved. Fails if the others would fail as well. */
async function saveOne(entry: Entry, saved: Saved): Promise<boolean> {
  const { key, kind, tmdbId, titleId, finishedOn, lastSeason, rating } = entry
  const isFinished = finishedOn.text !== ''
  // Kept before sending, because the tab may be closed before the answer comes.
  changeEntry(key, { isUnsure: true, problem: null, errors: {} })
  try {
    const answer = await saveEntry(
      {
        kind,
        tmdbId,
        finishedOn: finishedOn.text || null,
        lastSeason: isFinished ? lastSeason : null,
        rating: isFinished ? rating : null,
        isRepeat: titleId !== null,
      },
      key,
    )
    if (titleId === null) saved.titles++
    else saved.viewings++
    if (answer.posterFailed) saved.withoutPoster++
    // The next entry of the same Title adds another Viewing.
    pointOut(entry, answer.titleId)
    return true
  } catch (error) {
    if (!(error instanceof ApiError) || isUnanswered(error)) throw error
    // Refused before the server looked whether it has the entry already.
    const isUnsure = error.status === 401 && entry.isUnsure
    if (error.status === 409) pointOut(entry, error.titleId)
    changeEntry(key, { isUnsure, ...whatWentWrong(error, isFinished) })
    // What TMDB says about the seasons has changed since they were loaded.
    if (error.fieldErrors.lastSeason) void loadSeasons({ ...entry, lastSeason: null })
    if (error.status === 401 || isTmdbClosed(error)) throw error
    return false
  }
}

/** Tells all entries of a Title that it is on the reel. */
function pointOut(entry: Entry, titleId: number | null) {
  for (const other of currentEntries()) if (isSameTitle(other, entry)) changeEntry(other.key, { titleId })
}

/** Whether this is from what stands in front of the server, which gave no answer itself. */
const isUnanswered = ({ status, problem }: ApiError) => problem === null && [502, 503, 504].includes(status)

/** Whether TMDB answers no request for now. If it is only slow, the next one may work. */
const isTmdbClosed = ({ problem }: ApiError) => problem === 'not-set-up' || problem === 'refused' || problem === 'busy'

function savedMessage({ titles, viewings, withoutPoster }: Saved): string {
  const parts = [
    titles > 0 && (titles === 1 ? '1 title' : `${titles} titles`),
    viewings > 0 && (viewings === 1 ? '1 more viewing' : `${viewings} more viewings`),
  ].filter((part) => part !== false)
  const message = `${parts.join(' and ')} ${titles + viewings === 1 ? 'is' : 'are'} saved.`
  if (withoutPoster === 0) return message
  return `${message} ${withoutPoster === 1 ? '1 poster' : `${withoutPoster} posters`} could not be fetched.`
}

function whatWentWrong(error: ApiError, isFinished: boolean): Partial<Entry> {
  const { status, fieldErrors } = error
  if (status === 409) {
    return isFinished
      ? { problem: 'This is on the reel already. Save again to add another viewing.' }
      : { errors: { finishedOn: 'Enter when you finished it, or remove it from the list.' } }
  }
  if (status === 400) {
    const { finishedOn, lastSeason, ...others } = fieldErrors
    return { errors: { finishedOn, lastSeason }, problem: Object.values(others)[0] ?? null }
  }
  if (status === 401) return {}
  return { problem: tmdbProblemMessage(error) ?? 'Saving failed. Try again.' }
}

function generalProblem(error: Error): string {
  if (error instanceof ApiError && error.status === 401) return 'Your session has ended. Log in again in another tab, then save.'
  if (error instanceof ApiError && error.problem) return tmdbProblemMessage(error)!
  if (error instanceof ApiError || error instanceof TypeError) return 'Saving failed. Check your connection and try again.'
  return 'Some titles could not be saved. They are still on your list.'
}

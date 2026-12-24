import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FinishedOnField } from '@/components/FinishedOnField'
import { LastSeasonField } from '@/components/LastSeasonField'
import { RatingInput } from '@/components/Rating'
import { StatusLabel } from '@/components/StatusLabel'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ApiError,
  correctStretch,
  deleteViewing,
  finishViewing,
  rateViewing,
  recordViewing,
  startViewing,
  type FieldErrors,
  type Stretch,
  type Title,
  type Viewing,
  type ViewingDetails,
} from '@/lib/api'
import { toFinishedOn } from '@/lib/finished-on'
import { formatDate, formatSeasons, today } from '@/lib/format'
import { reelQuery, titleQuery, viewingsQuery } from '@/lib/queries'
import { suggestedSeason } from '@/lib/seasons'

/** What the Owner is asked about in the dialog. */
type Task = DetailsTask | { kind: 'delete'; viewing: Viewing }
/** Marking as watched and recording a past Viewing differ only in whether today is suggested. */
type DetailsTask = { kind: 'start' | 'watched' | 'record' } | { kind: 'finish' | 'correct'; viewing: Viewing }

/** One request of the Owner. It stays after closing, so the dialog keeps its content while it fades out. */
type Dialog = { request: number; task: Task; open: boolean }

/** All Viewings of a Title, which the Owner can also change here. */
export function Viewings({ title }: { title: Title }) {
  const viewings = useQuery(viewingsQuery(String(title.id)))
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const lastRequest = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  function show(request: number, task: Task, openedBy: Element | null) {
    opener.current = openedBy as HTMLElement | null
    setDialog({ request, task, open: true })
  }

  const ask = (task: Task) => show(++lastRequest.current, task, document.activeElement)

  /** Starts from the current details, because those on the page may have been corrected elsewhere. Fails if they can't be loaded. */
  async function askForCorrection(viewingId: number) {
    const request = ++lastRequest.current
    const openedBy = document.activeElement
    const { data } = await viewings.refetch({ throwOnError: true })
    const viewing = data?.find(({ id }) => id === viewingId)
    if (viewing && request === lastRequest.current) show(request, { kind: 'correct', viewing }, openedBy)
  }

  /** Closes the dialog of one request, but not a later one that was opened while the first was still saving. */
  const close = (request: number) =>
    setDialog((current) => (current?.request === request ? { ...current, open: false } : current))

  if (!viewings.data) {
    return (
      viewings.isError && (
        <div role="alert" data-pond="calm" className="on-water grid justify-items-start gap-3">
          <p>The viewings could not be loaded.</p>
          <Button variant="outline" onClick={() => viewings.refetch()}>
            Try again
          </Button>
        </div>
      )
    )
  }
  const list = viewings.data

  return (
    <section aria-labelledby="viewings" data-pond="calm" className="surface-soft p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="viewings" ref={heading} tabIndex={-1} className="text-[clamp(2.5rem,4.4vw,4.25rem)] outline-none">
          Viewings
        </h2>
        <div className="flex flex-wrap gap-2">
          {/* Only one Viewing can be in progress. */}
          {list.every((viewing) => viewing.status === 'finished') && (
            <>
              <Button variant="outline" onClick={() => ask({ kind: 'start' })}>
                {list.length > 0 ? 'Watch again' : 'Start watching'}
              </Button>
              <Button variant="outline" onClick={() => ask({ kind: 'watched' })}>
                Mark as watched
              </Button>
            </>
          )}
          <Button variant="outline" onClick={() => ask({ kind: 'record' })}>
            Add past viewing
          </Button>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="mt-2">Not watched yet.</p>
      ) : (
        <ul className="mt-4 divide-y-2 divide-current/35">
          {list.map((viewing) => (
            <li key={viewing.id} className="py-5 last:pb-0">
              <StatusLabel status={viewing.status} />
              {viewing.stretches.map((stretch, index) => (
                <StretchDetails key={index} stretch={stretch} />
              ))}
              {viewing.status === 'finished' && <ViewingRating titleId={title.id} viewing={viewing} />}
              <Controls viewing={viewing} ask={ask} askForCorrection={askForCorrection} />
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={dialog?.open ?? false} onOpenChange={() => dialog && close(dialog.request)}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The button that opened the dialog may be gone, for example after deleting the Viewing.
            const target = opener.current?.isConnected ? opener.current : heading.current
            target?.focus()
          }}
        >
          {dialog &&
            (dialog.task.kind === 'delete' ? (
              <DeleteViewing
                key={dialog.request}
                title={title}
                viewing={dialog.task.viewing}
                close={() => close(dialog.request)}
              />
            ) : (
              <DetailsForm key={dialog.request} title={title} task={dialog.task} close={() => close(dialog.request)} />
            ))}
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function StretchDetails({ stretch }: { stretch: Stretch }) {
  const { startedOn, finishedOn } = stretch
  const seasons = formatSeasons(stretch)
  return (
    <p className="flex flex-wrap gap-x-6">
      {startedOn && (
        <span>
          Started <time dateTime={startedOn}>{formatDate(startedOn)}</time>
        </span>
      )}
      {finishedOn && (
        <span>
          Finished <time dateTime={finishedOn}>{formatDate(finishedOn)}</time>
        </span>
      )}
      {seasons && <span>{seasons}</span>}
    </p>
  )
}

function ViewingRating({ titleId, viewing }: { titleId: number; viewing: Viewing }) {
  // One after another, so that the last choice wins however fast the arrow keys move through the stars.
  const mutation = useViewingMutation(
    titleId,
    (rating: number | null) => rateViewing(viewing.id, rating),
    undefined,
    `rating-${viewing.id}`,
  )
  // Shown until it is saved. Kept here, because the mutation reports itself only after the click was drawn.
  const [chosen, setChosen] = useState<number | null>()
  const finishedOn = viewing.stretches.at(-1)?.finishedOn

  function rate(rating: number | null) {
    setChosen(rating)
    // Only called for the latest choice.
    mutation.mutate(rating, { onSettled: () => setChosen(undefined) })
  }

  return (
    <>
      <RatingInput
        name={`rating-${viewing.id}`}
        context={finishedOn ? `for the viewing finished ${whenever(finishedOn)}` : ''}
        rating={chosen === undefined ? (viewing.rating ?? null) : chosen}
        onChange={rate}
      />
      {mutation.isError && <ErrorMessage error={mutation.error} className="mt-2" />}
    </>
  )
}

type ControlsProps = {
  viewing: Viewing
  ask: (task: Task) => void
  askForCorrection: (viewingId: number) => Promise<void>
}

function Controls({ viewing, ask, askForCorrection }: ControlsProps) {
  const inProgress = viewing.status === 'in-progress'
  const editing = useMutation({ mutationFn: () => askForCorrection(viewing.id) })

  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {inProgress && (
          <Button size="sm" onClick={() => ask({ kind: 'finish', viewing })}>
            Finish
          </Button>
        )}
        {/* Not disabled while loading, because that would take the keyboard focus away. */}
        <Button size="sm" variant="outline" onClick={() => !editing.isPending && editing.mutate()}>
          Edit
        </Button>
        <Button size="sm" variant="outline" onClick={() => ask({ kind: 'delete', viewing })}>
          {inProgress ? 'Give up' : 'Delete'}
        </Button>
      </div>
      {editing.isError && (
        <p role="alert" className="problem mt-2">
          The current details could not be loaded. Try again.
        </p>
      )}
    </>
  )
}

const headings = {
  start: 'Start watching',
  watched: 'Mark as watched',
  record: 'Add a past viewing',
  finish: 'Finish this viewing',
  correct: 'Edit this viewing',
}
const descriptions = {
  start: 'When did you start this title?',
  watched: 'When did you finish this title? The start date is optional.',
  record: 'For a title you watched before. The start date is optional.',
  finish: 'When did you finish this title?',
  correct: 'Correct when you watched this title.',
}
const submitLabels = { start: 'Start', watched: 'Mark as watched', record: 'Add viewing', finish: 'Finish', correct: 'Save' }

function DetailsForm({ title, task, close }: { title: Title; task: DetailsTask; close: () => void }) {
  const viewing = 'viewing' in task ? task.viewing : null
  const stretch = viewing?.stretches.at(-1)
  // What is recorded so far, as opposed to what is suggested.
  const recorded = task.kind === 'correct' ? stretch : undefined
  const [startedOn, setStartedOn] = useState(() => (task.kind === 'start' ? today() : (recorded?.startedOn ?? '')))
  const [finishedOn, setFinishedOn] = useState(() =>
    toFinishedOn(task.kind === 'finish' || task.kind === 'watched' ? today() : (recorded?.finishedOn ?? null)),
  )
  const [lastSeason, setLastSeason] = useState(() => (recorded?.finishedOn ? recorded.lastSeason : suggestedSeason(title.seasons)))
  const [rating, setRating] = useState<number | null>(null)
  const [incomplete, setIncomplete] = useState<FieldErrors>({})
  const isNew = task.kind === 'watched' || task.kind === 'record'
  // A Viewing that was finished may lack its start date, both when it is recorded and when it is corrected.
  const startOptional = isNew || (task.kind === 'correct' && !recorded?.startedOn)
  const mutation = useViewingMutation(
    title.id,
    () => {
      if (task.kind === 'start') return startViewing(title.id, startedOn)
      const details: ViewingDetails = {
        startedOn: showsStart ? startedOn : null,
        finishedOn: showsFinish ? finishedOn.text : null,
        lastSeason: showsSeason ? lastSeason : null,
      }
      if (task.kind === 'finish') return finishViewing(task.viewing.id, { ...details, rating })
      if (task.kind === 'correct') return correctStretch(task.viewing.id, task.viewing.stretches.length, details)
      return recordViewing(title.id, { ...details, rating })
    },
    close,
  )
  const errors: FieldErrors = { ...(mutation.error instanceof ApiError ? mutation.error.fieldErrors : {}), ...incomplete }
  // Who only knows the year does not know when it began.
  const showsStart = task.kind !== 'finish' && !finishedOn.onlyYear
  // The error covers a Viewing that was finished elsewhere after the form was opened.
  const showsFinish = isNew || task.kind === 'finish' || !!recorded?.finishedOn || !!errors.finishedOn
  const showsSeason = title.kind === 'series' && showsFinish

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // A half-typed date looks empty, which would silently save a Viewing without its optional start date.
    const start = event.currentTarget.elements.namedItem('startedOn') as HTMLInputElement | null
    if (start?.validity.badInput) setIncomplete({ startedOn: 'Enter a complete date, or leave it empty.' })
    else mutation.mutate()
  }

  function forgetErrors() {
    setIncomplete({})
    if (!mutation.isPending) mutation.reset()
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <AlertDialogHeader>
        <AlertDialogTitle>{headings[task.kind]}</AlertDialogTitle>
        <AlertDialogDescription>{descriptions[task.kind]}</AlertDialogDescription>
      </AlertDialogHeader>
      {showsStart && (
        <DateField
          id="startedOn"
          label={startOptional ? 'Started on (optional)' : 'Started on'}
          optional={startOptional}
          value={startedOn}
          error={errors.startedOn}
          onChange={(value) => {
            setStartedOn(value)
            forgetErrors()
          }}
        />
      )}
      {showsFinish && (
        <FinishedOnField
          id="finishedOn"
          value={finishedOn}
          mayBeYear={task.kind !== 'finish'}
          error={errors.finishedOn}
          onChange={(value) => {
            setFinishedOn(value)
            forgetErrors()
          }}
        />
      )}
      {showsSeason && (
        <LastSeasonField
          id="lastSeason"
          seasons={title.seasons}
          value={lastSeason}
          recorded={recorded?.finishedOn ? recorded.lastSeason : undefined}
          error={errors.lastSeason}
          onChange={(value) => {
            setLastSeason(value)
            forgetErrors()
          }}
        />
      )}
      {(isNew || task.kind === 'finish') && (
        <div>
          <p aria-hidden>Rating (optional)</p>
          <RatingInput name="rating" context="(optional)" rating={rating} onChange={setRating} />
        </div>
      )}
      {mutation.isError && Object.keys(errors).length === 0 && <ErrorMessage error={mutation.error} />}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button type="submit" disabled={mutation.isPending}>
          {submitLabels[task.kind]}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

type DateFieldProps = {
  id: string
  label: string
  value: string
  error?: string
  optional?: boolean
  onChange: (value: string) => void
}

function DateField({ id, label, value, error, optional, onChange }: DateFieldProps) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type="date"
        required={!optional}
        max={today()}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

/** Deletes a Viewing. For one in progress, this is how the Owner gives up on it. */
function DeleteViewing({ title, viewing, close }: { title: Title; viewing: Viewing; close: () => void }) {
  const mutation = useViewingMutation(title.id, () => deleteViewing(viewing.id), close)
  const inProgress = viewing.status === 'in-progress'
  const { startedOn } = viewing.stretches[0]
  const { finishedOn } = viewing.stretches[viewing.stretches.length - 1]

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{inProgress ? 'Give up this viewing?' : 'Delete this viewing?'}</AlertDialogTitle>
        <AlertDialogDescription>
          The viewing you {finishedOn ? `finished ${whenever(finishedOn)}` : `started ${whenever(startedOn!)}`} is deleted for good.
          The title stays on the reel.
        </AlertDialogDescription>
        {mutation.isError && <ErrorMessage error={mutation.error} />}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Keep viewing</AlertDialogCancel>
        <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {inProgress ? 'Give up' : 'Delete viewing'}
        </Button>
      </AlertDialogFooter>
    </>
  )
}

/** Such as on 5 January 2026, or in 2026. */
const whenever = (date: string) => `${date.length === 4 ? 'in' : 'on'} ${formatDate(date)}`

/** Saves a change to a Viewing and refreshes everything that shows it before calling [onDone]. */
function useViewingMutation<T = void>(
  titleId: number,
  save: (input: T) => Promise<unknown>,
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
    // The server may have refused because the Viewing was changed elsewhere in the meantime.
    onError: (error) => {
      if (error instanceof ApiError) void refresh()
    },
  })
}

function ErrorMessage({ error, className = '' }: { error: Error; className?: string }) {
  return (
    <p role="alert" className={`problem ${className}`}>
      {errorText(error)}
    </p>
  )
}

function errorText(error: Error): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 401) return 'Your session has ended. Log in again in another tab, then try again.'
  if (status === 404) return 'This is no longer on the reel.'
  if (status === 409) return 'This does not fit the current state of the viewings. They may have changed in another tab.'
  return 'Saving failed. Check your connection and try again.'
}

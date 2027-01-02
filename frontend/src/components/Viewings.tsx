import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { DateField } from '@/components/DateField'
import { FinishedOnField } from '@/components/FinishedOnField'
import { LastSeasonField } from '@/components/LastSeasonField'
import { OnlineButton } from '@/components/OnlineButton'
import { RatingInput } from '@/components/Rating'
import { SavingError } from '@/components/SavingError'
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
import {
  ApiError,
  correctStretch,
  deleteViewing,
  finishViewing,
  rateViewing,
  recordViewing,
  startViewing,
  stopGoingOn,
  type FieldErrors,
  type Stretch,
  type Title,
  type Viewing,
  type ViewingDetails,
} from '@/lib/api'
import { toFinishedOn } from '@/lib/finished-on'
import { formatDate, formatNumbers, formatSeasons, today } from '@/lib/format'
import { viewingsQuery } from '@/lib/queries'
import { startedSeasons, suggestedSeason } from '@/lib/seasons'
import { useIsDialogSaving, useTitleMutation } from '@/lib/title-mutation'

/** What the Owner is asked about in the dialog. */
type Task = DetailsTask | { kind: 'delete'; viewing: Viewing }
/** Marking as watched and recording a past Viewing differ only in whether today is suggested. */
type DetailsTask =
  | { kind: 'start' | 'watched' | 'record' }
  | { kind: 'finish'; viewing: Viewing }
  /** The number says which Stretch, counted from 1. */
  | { kind: 'correct'; viewing: Viewing; number: number }

/** One request of the Owner. It stays after closing, so the dialog keeps its content while it fades out. */
type Dialog = { request: number; task: Task; open: boolean }

/** All Viewings of a Title, which the Owner can also change here. */
export function Viewings({ title }: { title: Title }) {
  const viewings = useQuery(viewingsQuery(String(title.id)))
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const isSaving = useIsDialogSaving()
  const lastRequest = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  function show(request: number, task: Task, openedBy: Element | null) {
    opener.current = openedBy as HTMLElement | null
    setDialog({ request, task, open: true })
  }

  const ask = (task: Task) => show(++lastRequest.current, task, document.activeElement)

  /** Starts from the current details, because those on the page may have been corrected elsewhere. Fails if they can't be loaded. */
  async function askForCorrection(viewingId: number, number: number) {
    const request = ++lastRequest.current
    const openedBy = document.activeElement
    const { data } = await viewings.refetch({ throwOnError: true })
    const viewing = data?.find(({ id }) => id === viewingId)
    // Someone may also have given up going on with it.
    if (viewing?.stretches[number - 1] && request === lastRequest.current) {
      show(request, { kind: 'correct', viewing, number }, openedBy)
    }
  }

  /** Closes the dialog of one request, but not a later one that was opened while the first was still saving. */
  const close = (request: number) =>
    setDialog((current) => (current?.request === request ? { ...current, open: false } : current))

  if (!viewings.data) {
    return (
      viewings.isError && (
        <div role="alert" data-block className="surface-deep block-space grid justify-items-start gap-3">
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
    <section aria-labelledby="viewings" data-block className="surface-deep block-space">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="viewings" ref={heading} tabIndex={-1} className="lead-text outline-none">
          Viewings
        </h2>
        <div className="flex flex-wrap gap-2">
          {/* Only one Viewing can be in progress. */}
          {list.every((viewing) => viewing.status === 'finished') && (
            <>
              <OnlineButton variant="outline" onClick={() => ask({ kind: 'start' })}>
                {startLabel(title)}
              </OnlineButton>
              {/* With a New Season, this would look like the way to say that it was watched. */}
              {title.newSeasons.length === 0 && (
                <OnlineButton variant="outline" onClick={() => ask({ kind: 'watched' })}>
                  Mark as watched
                </OnlineButton>
              )}
            </>
          )}
          <OnlineButton variant="outline" onClick={() => ask({ kind: 'record' })}>
            Add past viewing
          </OnlineButton>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="mt-2">Not watched yet.</p>
      ) : (
        <ul className="mt-4 divide-y-2 divide-current/35">
          {list.map((viewing) => (
            <li key={viewing.id} className="py-5 last:pb-0">
              <StatusLabel status={viewing.status} />
              {viewing.stretches.length === 1 ? (
                <StretchDetails stretch={viewing.stretches[0]} />
              ) : (
                <ol aria-label="Stretches" className="my-2 grid gap-3">
                  {viewing.stretches.map((stretch, index) => (
                    <li key={index} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-l-3 pl-3">
                      <StretchDetails stretch={stretch} />
                      <EditButton
                        label={`Edit stretch ${index + 1}`}
                        open={() => askForCorrection(viewing.id, index + 1)}
                      />
                    </li>
                  ))}
                </ol>
              )}
              {viewing.status === 'finished' && <ViewingRating titleId={title.id} viewing={viewing} />}
              <Controls viewing={viewing} ask={ask} askForCorrection={askForCorrection} />
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={dialog?.open ?? false} onOpenChange={() => dialog && !isSaving() && close(dialog.request)}>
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
                titleId={title.id}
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
  const mutation = useTitleMutation(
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
      {mutation.isError && <SavingError error={mutation.error} className="mt-2" />}
    </>
  )
}

type ControlsProps = {
  viewing: Viewing
  ask: (task: Task) => void
  askForCorrection: (viewingId: number, number: number) => Promise<void>
}

function Controls({ viewing, ask, askForCorrection }: ControlsProps) {
  const inProgress = viewing.status === 'in-progress'
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {inProgress && (
        <OnlineButton size="sm" onClick={() => ask({ kind: 'finish', viewing })}>
          Finish
        </OnlineButton>
      )}
      {/* Of several Stretches, each has its own. */}
      {viewing.stretches.length === 1 && <EditButton open={() => askForCorrection(viewing.id, 1)} />}
      {/* Two buttons, so that the focus does not stay on Delete after giving up. */}
      <OnlineButton key={viewing.status} size="sm" variant="outline" onClick={() => ask({ kind: 'delete', viewing })}>
        {inProgress ? 'Give up' : 'Delete'}
      </OnlineButton>
    </div>
  )
}

/** Opens the correction of a Stretch once its current details are loaded. */
function EditButton({ label, open }: { label?: string; open: () => Promise<void> }) {
  const editing = useMutation({ mutationFn: open })
  return (
    <>
      {/* Not disabled while loading, because that would take the keyboard focus away. */}
      <OnlineButton size="sm" variant="outline" aria-label={label} onClick={() => !editing.isPending && editing.mutate()}>
        Edit
      </OnlineButton>
      {editing.isError && (
        <p role="alert" className="problem order-last basis-full">
          The current details could not be loaded. Try again.
        </p>
      )}
    </>
  )
}

/** Watching a series again is not the same as going on with it, so its button says from where. */
function startLabel({ kind, status }: Title): string {
  if (status === 'want-to-watch') return 'Start watching'
  return kind === 'series' ? 'Watch again from the start' : 'Watch again'
}

const headings = {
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

function heading(title: Title, task: DetailsTask): string {
  if (task.kind === 'start') return startLabel(title)
  if (task.kind === 'correct' && task.viewing.stretches.length > 1) return `Edit stretch ${task.number} of this viewing`
  return headings[task.kind]
}

/** Says for a series watched before what is easily mistaken for going on with it. */
function description(title: Title, { kind }: DetailsTask): string {
  const isNew = kind === 'start' || kind === 'watched' || kind === 'record'
  if (!isNew || title.kind === 'film' || title.status === 'want-to-watch') return descriptions[kind]
  const goOn = title.newSeasons.length > 0 ? ` To watch only what is new, go on with ${formatNumbers(title.newSeasons)} instead.` : ''
  return `This is a new viewing that begins with season 1.${goOn} ${descriptions[kind]}`
}

const submitLabels = { start: 'Start', watched: 'Mark as watched', record: 'Add viewing', finish: 'Finish', correct: 'Save' }

function DetailsForm({ title, task, close }: { title: Title; task: DetailsTask; close: () => void }) {
  const viewing = 'viewing' in task ? task.viewing : null
  const index = task.kind === 'correct' ? task.number - 1 : -1
  const stretch = viewing?.stretches.at(index)
  const firstSeason = stretch?.firstSeason ?? 1
  const later = task.kind === 'correct' ? task.viewing.stretches.slice(task.number) : []
  // What is recorded so far, as opposed to what is suggested.
  const recorded = task.kind === 'correct' ? stretch : undefined
  const [startedOn, setStartedOn] = useState(() => (task.kind === 'start' ? today() : (recorded?.startedOn ?? '')))
  const [finishedOn, setFinishedOn] = useState(() =>
    toFinishedOn(task.kind === 'finish' || task.kind === 'watched' ? today() : (recorded?.finishedOn ?? null)),
  )
  const [lastSeason, setLastSeason] = useState(() => (recorded?.finishedOn ? recorded.lastSeason : suggestedSeason(title.seasons, firstSeason)))
  const [rating, setRating] = useState<number | null>(viewing?.ratingSetAside ?? null)
  const [incomplete, setIncomplete] = useState<FieldErrors>({})
  const isNew = task.kind === 'watched' || task.kind === 'record'
  // A Viewing that was finished may lack its start date, both when it is recorded and when it is corrected.
  const startOptional = isNew || (task.kind === 'correct' && !recorded?.startedOn)
  const mutation = useTitleMutation(
    title.id,
    () => {
      if (task.kind === 'start') return startViewing(title.id, startedOn)
      const details: ViewingDetails = {
        startedOn: showsStart ? startedOn : null,
        finishedOn: showsFinish ? finishedOn.text : null,
        lastSeason: showsSeason ? lastSeason : null,
      }
      if (task.kind === 'finish') return finishViewing(task.viewing.id, { ...details, rating })
      if (task.kind === 'correct') return correctStretch(task.viewing.id, task.number, details)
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
  // The next Stretch follows on by itself, but needs at least one season.
  const end = later.find((each) => each.lastSeason !== null)?.lastSeason ?? startedSeasons(title.seasons).at(-1)?.number
  const limit = later.length > 0 && end ? end - 1 : undefined
  const movesNext = later.length > 0 && lastSeason !== null && lastSeason !== recorded?.lastSeason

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
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4">
      <AlertDialogHeader>
        <AlertDialogTitle>{heading(title, task)}</AlertDialogTitle>
        <AlertDialogDescription>{description(title, task)}</AlertDialogDescription>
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
          seasons={title.refreshedAt ? title.seasons : null}
          first={firstSeason}
          limit={limit}
          hint={movesNext ? `The next stretch then begins with season ${lastSeason + 1}.` : undefined}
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
          {viewing?.ratingSetAside && <p className="text-sm">Suggested is the one from before you went on.</p>}
          <RatingInput name="rating" context="(optional)" rating={rating} onChange={setRating} />
        </div>
      )}
      {mutation.isError && Object.keys(errors).length === 0 && <SavingError error={mutation.error} />}
      <AlertDialogFooter>
        <AlertDialogCancel aria-disabled={mutation.isPending}>Cancel</AlertDialogCancel>
        <OnlineButton type="submit" busy={mutation.isPending}>
          {submitLabels[task.kind]}
        </OnlineButton>
      </AlertDialogFooter>
    </form>
  )
}

/** Deletes a Viewing. For one in progress, this is how the Owner gives up on it, or only on going on with it. */
function DeleteViewing({ titleId, viewing, close }: { titleId: number; viewing: Viewing; close: () => void }) {
  const inProgress = viewing.status === 'in-progress'
  const previous = inProgress ? viewing.stretches.at(-2) : undefined
  const mutation = useTitleMutation(titleId, () => (previous ? stopGoingOn(viewing.id) : deleteViewing(viewing.id)), close)
  const { startedOn, finishedOn } = viewing.stretches[viewing.stretches.length - 1]

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {previous ? 'Give up going on?' : inProgress ? 'Give up this viewing?' : 'Delete this viewing?'}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {previous
            ? `Only the stretch you started ${whenever(startedOn!)} is deleted. The viewing is then finished as before, ` +
              `${whenever(previous.finishedOn!)}, ${viewing.ratingSetAside ? 'with its rating' : 'without a rating'}.`
            : `The viewing you ${finishedOn ? `finished ${whenever(finishedOn)}` : `started ${whenever(startedOn!)}`} is deleted ` +
              `for good${viewing.stretches.length > 1 ? ', with all its stretches' : ''}. The title stays on the reel.`}
        </AlertDialogDescription>
        {mutation.isError && <SavingError error={mutation.error} />}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel aria-disabled={mutation.isPending}>{previous ? 'Keep going on' : 'Keep viewing'}</AlertDialogCancel>
        <OnlineButton busy={mutation.isPending} onClick={() => mutation.mutate()}>
          {inProgress ? 'Give up' : 'Delete viewing'}
        </OnlineButton>
      </AlertDialogFooter>
    </>
  )
}

/** Such as on 5 January 2026, or in 2026. */
const whenever = (date: string) => `${date.length === 4 ? 'in' : 'on'} ${formatDate(date)}`

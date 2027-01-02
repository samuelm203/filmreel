import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Filling } from '@/components/Filling'
import { OnlineButton } from '@/components/OnlineButton'
import { SavingError } from '@/components/SavingError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, removeGoal, setGoal, type Goal, type Kind } from '@/lib/api'
import { goalsQuery, useGoals } from '@/lib/queries'

const plurals: Record<Kind, string> = { series: 'series', film: 'films' }

/** The goals of the current year above the reel, if there are any. */
export function ReelGoals() {
  const goals = useGoals().data?.goals.filter(({ ahead }) => ahead !== null) ?? []
  return goals.map((goal) => (
    <Link
      key={goal.kind}
      to="/statistics"
      data-block
      className="surface-soft block-space group @container relative flex flex-col justify-between gap-6 focus-visible:outline-offset-[-0.6rem]"
    >
      <span className="sr-only">Yearly goal:</span>
      <Progress goal={goal} />
    </Link>
  ))
}

/** Fills the block that it is in, which needs `relative`. */
function Progress({ goal }: { goal: Goal }) {
  const { year, kind, viewings, finished } = goal
  return (
    <>
      <Filling share={finished / viewings} />
      <p className="relative">
        {viewings === 1 ? kind : plurals[kind]} in {year}
      </p>
      <p className="relative text-[min(14cqi,5rem)] leading-none font-extrabold tracking-[-0.09em] [font-stretch:112%] group-hover:underline">
        {finished} of {viewings}
      </p>
      <p className="relative">{standing(goal)}</p>
    </>
  )
}

/** Such as: 2 behind. */
function standing({ viewings, finished, ahead }: Goal): string | null {
  if (finished >= viewings) return 'Goal reached'
  if (!ahead) return ahead === null ? null : 'On track'
  return `${Math.abs(ahead)} ${ahead < 0 ? 'behind' : 'ahead'}`
}

/** Shows the goals of this year and lets the Owner set, change and remove each. */
export function GoalSection() {
  const { data, isError, refetch } = useGoals()
  if (!data) {
    return (
      isError && (
        <div role="alert" data-block className="surface-soft block-space grid justify-items-start gap-3">
          <p>The yearly goals could not be loaded.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      )
    )
  }
  return (
    <section data-block className="surface-soft">
      <h2 className="lead-text block-space">Goals for {data.thisYear}</h2>
      <div className="grid md:grid-cols-2">
        {(['series', 'film'] as const).map((kind) => (
          <EditableGoal
            key={kind}
            year={data.thisYear}
            kind={kind}
            goal={data.goals.find((goal) => goal.year === data.thisYear && goal.kind === kind)}
          />
        ))}
      </div>
    </section>
  )
}

type EditableGoalProps = { year: number; kind: Kind; goal?: Goal }

function EditableGoal({ year, kind, goal }: EditableGoalProps) {
  const [isEditing, setIsEditing] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  return (
    <div className="block-space @container relative min-w-0">
      <h3 ref={heading} tabIndex={-1} className="relative z-10 mb-3 text-lg outline-none">
        {plurals[kind]}
      </h3>
      {goal && (
        <div className="grid gap-3">
          <Progress goal={goal} />
        </div>
      )}
      {isEditing ? (
        <GoalForm
          year={year}
          kind={kind}
          goal={goal}
          close={() => {
            setIsEditing(false)
            heading.current?.focus()
          }}
        />
      ) : (
        <>
          {!goal && <p className="relative">How many {plurals[kind]} do you want to finish this year?</p>}
          <OnlineButton
            className="relative mt-4"
            variant={goal ? 'outline' : 'default'}
            aria-label={`${goal ? 'Change goal' : 'Set a goal'} for ${plurals[kind]}`}
            onClick={() => setIsEditing(true)}
          >
            {goal ? 'Change goal' : 'Set a goal'}
          </OnlineButton>
        </>
      )}
    </div>
  )
}

function GoalForm({ year, kind, goal, close }: EditableGoalProps & { close: () => void }) {
  const [viewings, setViewings] = useState(String(goal?.viewings ?? ''))
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (change: 'set' | 'remove') => {
      if (change === 'remove') await removeGoal(year, kind)
      else await setGoal(year, kind, viewings === '' ? null : Number(viewings))
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: goalsQuery.queryKey })
      close()
    },
  })
  const error = mutation.error instanceof ApiError ? mutation.error.fieldErrors.viewings : undefined

  useEffect(() => {
    if (mutation.error) input.current?.focus()
  }, [mutation.error])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!mutation.isPending) mutation.mutate('set')
  }

  return (
    <form onSubmit={submit} noValidate className="relative mt-4 grid gap-4">
      <div className="grid max-w-60 gap-2">
        <Label htmlFor={id}>{plurals[kind]} to finish</Label>
        <Input
          ref={input}
          id={id}
          type="number"
          inputMode="numeric"
          required
          autoFocus
          min={1}
          max={1000}
          step={1}
          value={viewings}
          readOnly={mutation.isPending}
          onChange={(event) => {
            setViewings(event.target.value)
            mutation.reset()
          }}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="problem">
          {error}
        </p>
      )}
      {mutation.error && !error && <SavingError error={mutation.error} />}
      <div className="flex flex-wrap gap-2">
        <OnlineButton type="submit" busy={mutation.isPending}>
          Save goal
        </OnlineButton>
        <Button type="button" variant="outline" busy={mutation.isPending} onClick={close}>
          Cancel
        </Button>
        {goal && (
          <OnlineButton type="button" variant="ghost" busy={mutation.isPending} onClick={() => mutation.mutate('remove')}>
            Remove goal
          </OnlineButton>
        )}
      </div>
    </form>
  )
}

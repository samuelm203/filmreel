import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ProgressBar } from '@/components/ProgressBar'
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
  if (goals.length === 0) return null
  return (
    <Link
      to="/statistics"
      data-pond="calm"
      className="surface-soft group mt-8 grid max-w-xl gap-x-10 gap-y-4 p-4 outline-offset-4 sm:px-5 lg:max-w-5xl lg:auto-cols-fr lg:grid-flow-col"
      aria-label={`Yearly goals: ${goals.map(goalText).join(', ')}`}
    >
      {goals.map((goal) => (
        <Progress key={goal.kind} goal={goal} />
      ))}
    </Link>
  )
}

function Progress({ goal }: { goal: Goal }) {
  return (
    <div>
      <ProgressBar percentage={Math.min(100, (goal.finished / goal.viewings) * 100)} />
      <p className="mt-2 group-hover:underline">{goalText(goal)}</p>
    </div>
  )
}

/** Such as: 12 of 30 films in 2026 · 2 behind. */
function goalText({ year, kind, viewings, finished, ahead }: Goal): string {
  const count = `${finished} of ${viewings} ${viewings === 1 ? kind : plurals[kind]} in ${year}`
  if (finished >= viewings) return `${count} · goal reached`
  if (!ahead) return ahead === null ? count : `${count} · on track`
  return `${count} · ${Math.abs(ahead)}\u00a0${ahead < 0 ? 'behind' : 'ahead'}`
}

/** Shows the goals of this year and lets the Owner set, change and remove each. */
export function GoalSection({ className }: { className: string }) {
  const { data, isError, refetch } = useGoals()
  if (!data) {
    return (
      isError && (
        <div role="alert" data-pond="calm" className={`on-water grid justify-items-start gap-3 ${className}`}>
          <p>The yearly goals could not be loaded.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      )
    )
  }
  return (
    <section data-pond="calm" className={`surface-soft p-5 sm:p-7 ${className}`}>
      <h2 className="text-[clamp(2.5rem,4.4vw,4.25rem)]">Goals for {data.thisYear}</h2>
      <div className="mt-5 grid items-start gap-x-10 gap-y-9 md:grid-cols-2">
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
    <div className="min-w-0">
      <h3 ref={heading} tabIndex={-1} className="mb-3 text-3xl outline-none">
        {plurals[kind]}
      </h3>
      {goal && <Progress goal={goal} />}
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
          {!goal && <p>How many {plurals[kind]} do you want to finish this year?</p>}
          <Button
            className="mt-4"
            variant={goal ? 'outline' : 'default'}
            aria-label={`${goal ? 'Change goal' : 'Set a goal'} for ${plurals[kind]}`}
            onClick={() => setIsEditing(true)}
          >
            {goal ? 'Change goal' : 'Set a goal'}
          </Button>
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
    <form onSubmit={submit} noValidate className="mt-4 grid gap-4">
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
        <Button type="submit" disabled={mutation.isPending}>
          Save goal
        </Button>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={close}>
          Cancel
        </Button>
        {goal && (
          <Button type="button" variant="ghost" disabled={mutation.isPending} onClick={() => mutation.mutate('remove')}>
            Remove goal
          </Button>
        )}
      </div>
    </form>
  )
}

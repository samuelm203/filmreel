import { useState, type FormEvent } from 'react'
import { SavingError } from '@/components/SavingError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, renameTitle, type Title } from '@/lib/api'
import { focusHeading } from '@/lib/heading'
import { useTitleMutation } from '@/lib/title-mutation'

/**
 * Tells the Owner that TMDB no longer has a Title or that its details were deleted, and lets the Owner name it. Shows nothing
 * as long as neither is the case.
 */
export function OwnName({ title }: { title: Title }) {
  if (!title.gone && title.name !== null && !title.ownName) return null
  return (
    <section aria-labelledby="own-name" data-pond="calm" className="surface-pale mt-14 max-w-2xl p-5 sm:p-7">
      <h2 id="own-name" className="text-[clamp(2.5rem,4.4vw,4.25rem)]">
        {title.gone ? 'No longer on TMDB' : title.ownName ? 'Your own name' : 'Without a name'}
      </h2>
      <div className="mt-4 grid gap-3">
        <p>{explanation(title)}</p>
        {title.name === null && (
          <>
            <p>Visitors don't see it until it has a name.</p>
            {/* All that is left to tell what it is. */}
            {title.gone ? (
              <p>Its number on TMDB was {title.tmdbId}.</p>
            ) : (
              <a
                href={`https://www.themoviedb.org/${title.kind === 'series' ? 'tv' : 'movie'}/${title.tmdbId}`}
                className="w-fit underline decoration-2 underline-offset-4 hover:decoration-4"
              >
                Number {title.tmdbId} on TMDB
              </a>
            )}
          </>
        )}
        <NameForm title={title} />
      </div>
    </section>
  )
}

function explanation({ gone, ownName, refreshedAt }: Title): string {
  if (gone) {
    const details = refreshedAt ? 'What it said about this title is deleted 180 days after the last refresh.' : 'What it said about this title is deleted.'
    return `${details} ${ownName ? 'Your own name stays.' : 'A name of your own stays.'}`
  }
  if (ownName) return 'You gave this title its name. It is shown in place of the one from TMDB.'
  return 'Its details could not be refreshed for 180 days, so they were deleted. Once a refresh works, they are back.'
}

function NameForm({ title }: { title: Title }) {
  const [name, setName] = useState(title.ownName ?? '')
  const [saved, setSaved] = useState(title.ownName)
  // Saved here or changed elsewhere. The form itself stays, and the focus with it.
  if (saved !== title.ownName) {
    setSaved(title.ownName)
    setName(title.ownName ?? '')
  }
  const mutation = useTitleMutation(title.id, (next: string | null) => renameTitle(title.id, next))
  const error = mutation.error instanceof ApiError ? mutation.error.fieldErrors.name : undefined

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate(name)
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-2">
      <Label htmlFor="name">Your own name</Label>
      <Input
        id="name"
        required
        maxLength={200}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          if (!mutation.isPending) mutation.reset()
        }}
        aria-invalid={!!error}
        aria-describedby={error ? 'name-error' : undefined}
      />
      {error && (
        <p id="name-error" role="alert" className="problem">
          {error}
        </p>
      )}
      {mutation.isError && !error && <SavingError error={mutation.error} />}
      <div className="mt-1 flex flex-wrap gap-2">
        <Button type="submit" size="sm" busy={mutation.isPending}>
          Save name
        </Button>
        {title.ownName && (
          <Button
            size="sm"
            type="button"
            variant="outline"
            busy={mutation.isPending}
            // This button is about to disappear.
            onClick={() => mutation.mutate(null, { onSuccess: focusHeading })}
          >
            Remove your name
          </Button>
        )}
      </div>
    </form>
  )
}

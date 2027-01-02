import { OnlineButton } from '@/components/OnlineButton'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, searchPosterUrl, type SearchResult } from '@/lib/api'
import { formatKind } from '@/lib/format'
import { searchQuery } from '@/lib/queries'
import { tmdbProblemMessage } from '@/lib/tmdb'

/** How many results are shown at once. */
const PAGE = 10

/** Finds series and films by name. What can be done with a result is up to the page. */
export function TitleSearch({ children }: { children: (result: SearchResult) => ReactNode }) {
  const [text, setText] = useState('')
  const [searched, setSearched] = useState('')
  const search = useQuery(searchQuery(searched))
  const [shown, setShown] = useState(PAGE)
  const list = useRef<HTMLUListElement>(null)
  // Marking what has been added loads the results again, but they stay as they are meanwhile.
  const isSearching = search.isFetching && !search.data

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = text.trim()
    if (!next) {
      // The browser then says that the field is required, as for an empty one.
      flushSync(() => setText(''))
      event.currentTarget.reportValidity()
      return
    }
    if (next === searched && search.isError) search.refetch()
    setSearched(next)
    setShown(PAGE)
  }

  function showMore() {
    // The button may be gone afterwards, so the focus moves on to the first new result.
    flushSync(() => setShown(shown + PAGE))
    list.current?.children[shown]?.querySelector<HTMLElement>('a, button')?.focus()
  }

  return (
    <section aria-label="Search TMDB" data-block className="surface-soft block-space">
      <form role="search" onSubmit={submit} className="grid max-w-2xl grid-cols-1 gap-2">
        <Label htmlFor="title-search">Name of a series or film</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="title-search"
            type="search"
            required
            autoFocus
            maxLength={200}
            className="w-auto flex-[1_1_7rem]"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <OnlineButton type="submit" busy={isSearching}>
            Search
          </OnlineButton>
        </div>
      </form>
      <div role="status" className="mt-4 empty:hidden">
        {isSearching && <p>Searching…</p>}
        {search.data && (
          <p>{search.data.length > 0 ? 'From TMDB, best match first.' : 'Nothing found. Try other words, or the original name.'}</p>
        )}
        {!isSearching && search.isError && <p className="problem">{errorMessage(search.error)}</p>}
      </div>
      {search.data && search.data.length > 0 && (
        <ul ref={list} className="mt-2 max-w-2xl divide-y-2 divide-current/35">
          {search.data.slice(0, shown).map((result) => (
            <li key={`${result.kind}-${result.tmdbId}`} className="flex gap-4 py-3">
              <Thumbnail poster={result.poster} />
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-4 gap-y-2">
                {/* Narrow names stand beside what can be done, wide ones above it. */}
                <div className="min-w-0 flex-[1_1_9rem] wrap-anywhere">
                  <p className="strong-text text-lg leading-tight">{result.name}</p>
                  <p className="text-sm">{formatKind(result.kind, result.year)}</p>
                </div>
                {children(result)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {search.data && search.data.length > shown && (
        <Button type="button" variant="outline" className="mt-4" onClick={showMore}>
          Show more
        </Button>
      )}
    </section>
  )
}

function errorMessage(error: Error): string {
  if (error instanceof ApiError && error.fieldErrors.q) return error.fieldErrors.q
  if (error instanceof ApiError && error.status === 401) return 'Your session has ended. Log in again in another tab, then search.'
  return tmdbProblemMessage(error) ?? 'Searching failed. Check your connection and try again.'
}

export function Thumbnail({ poster }: { poster: string | null }) {
  const [isBroken, setIsBroken] = useState(false)
  const className = 'bg-current/20 aspect-2/3 w-14 shrink-0 self-start'
  if (!poster || isBroken) return <span aria-hidden className={className} />
  return (
    <img
      src={searchPosterUrl(poster)}
      alt=""
      loading="lazy"
      onError={() => setIsBroken(true)}
      className={`${className} object-cover`}
    />
  )
}

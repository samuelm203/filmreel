import { useSyncExternalStore } from 'react'
import type { FieldErrors, SearchResult, Season } from '@/lib/api'
import { toFinishedOn, type FinishedOn } from '@/lib/finished-on'

/** A series or film the Owner is about to add together with others. The one on top was collected last. */
export type Entry = SearchResult & {
  /** By this the server knows an entry that it has saved already. */
  key: string
  finishedOn: FinishedOn
  /** Of a series only, once they are loaded. */
  seasons: Season[] | null
  /** How far loading the seasons got. */
  lookup: 'searching' | 'failed' | null
  lastSeason: number | null
  rating: number | null
  /** Whether it was sent without an answer, so that the server may have saved it. */
  isUnsure: boolean
  /** Why saving it failed. */
  problem: string | null
  errors: FieldErrors
}

export const toEntry = (result: SearchResult): Entry => ({
  ...result,
  key: crypto.randomUUID(),
  finishedOn: toFinishedOn(null),
  seasons: null,
  lookup: null,
  lastSeason: null,
  rating: null,
  isUnsure: false,
  problem: null,
  errors: {},
})

export const isSameTitle = (one: SearchResult, other: SearchResult) => one.kind === other.kind && one.tmdbId === other.tmdbId

/**
 * Where the Title of an entry is already, so that the entry can only add another Viewing. Older entries are saved first,
 * and without a finish an entry has nothing to add to another one that has one.
 */
export function isAlready(entry: Entry, entries: Entry[]): 'on the reel' | 'on the list' | null {
  if (entry.titleId !== null) return 'on the reel'
  const place = entries.indexOf(entry)
  const isOnList = entries.some(
    (other, index) => other !== entry && isSameTitle(other, entry) && (index > place || (!entry.finishedOn.text && other.finishedOn.text)),
  )
  return isOnList ? 'on the list' : null
}

const KEY = 'entries'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const textOf = (value: unknown) => (typeof value === 'string' ? value : null)
const numberOf = (value: unknown) => (Number.isInteger(value) ? (value as number) : null)

/** Reads a stored entry, which may be broken or from another version. Without what identifies the Title, it is lost. */
function restored(value: unknown): Entry | null {
  if (!isObject(value)) return null
  const { kind, seasons, finishedOn, errors } = value
  const [key, name, tmdbId] = [textOf(value.key), textOf(value.name), numberOf(value.tmdbId)]
  if ((kind !== 'series' && kind !== 'film') || !key || !name || tmdbId === null) return null
  const hasSeasons = Array.isArray(seasons) && seasons.every((season) => isObject(season) && numberOf(season.number) !== null)
  return {
    kind,
    key,
    name,
    tmdbId,
    year: numberOf(value.year),
    poster: textOf(value.poster),
    titleId: numberOf(value.titleId),
    finishedOn: isObject(finishedOn)
      ? { text: textOf(finishedOn.text) ?? '', onlyYear: finishedOn.onlyYear === true }
      : toFinishedOn(null),
    seasons: hasSeasons ? seasons : null,
    // Loading does not go on after the page was left.
    lookup: kind === 'series' && !hasSeasons ? 'failed' : null,
    lastSeason: numberOf(value.lastSeason),
    rating: numberOf(value.rating),
    isUnsure: value.isUnsure === true,
    problem: textOf(value.problem),
    errors: isObject(errors)
      ? Object.fromEntries(Object.entries(errors).filter(([, message]) => typeof message === 'string'))
      : {},
  }
}

function stored(): Entry[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(entries) ? entries.map(restored).filter((entry) => entry !== null) : []
  } catch {
    return []
  }
}

let entries = stored()
const listeners = new Set<() => void>()

function show(next: Entry[]) {
  entries = next
  for (const listener of listeners) listener()
}

/** Writes at once rather than after drawing, so that closing the tab loses nothing. */
function store(next: Entry[]) {
  try {
    if (next.length > 0) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // Without storage the list lasts until the site is left.
  }
  show(next)
}

// Another tab has changed the list, or logged out. The key is missing if everything was deleted.
addEventListener('storage', ({ key }) => {
  if (key === KEY || key === null) show(stored())
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The list as it is now, for what goes on after the page was drawn. */
export const currentEntries = () => entries

/** The entries collected so far, which this device keeps until they are saved. */
export const useEntries = () => useSyncExternalStore(subscribe, currentEntries)

/** Puts an entry on top. */
export const addEntry = (entry: Entry) => store([entry, ...entries])

export const changeEntry = (key: string, changes: Partial<Entry>) =>
  store(entries.map((entry) => (entry.key === key ? { ...entry, ...changes } : entry)))

export const removeEntry = (key: string) => store(entries.filter((entry) => entry.key !== key))

export const discardEntries = () => store([])

/** How saving the list goes. It goes on when the page is left, so it is kept here. */
export type Saving = {
  /** Which entry is being saved, such as Saving 2 of 5; null if none is. */
  progress: string | null
  /** What happened last. */
  message: string
  /** What went wrong with the list as a whole. */
  problem: string | null
}

const nothing: Saving = { progress: null, message: '', problem: null }
let saving = nothing

export const currentSaving = () => saving

export const useSaving = () => useSyncExternalStore(subscribe, currentSaving)

export function changeSaving(changes: Partial<Saving>) {
  saving = { ...saving, ...changes }
  for (const listener of listeners) listener()
}

/** Forgets what happened last once it was seen. */
export function forgetOutcome() {
  if (saving.progress === null) changeSaving(nothing)
}

/** Forgets that the Titles which are not on the reel any more were on it. */
export function forgetRemoved(onReel: Set<number>) {
  const isRemoved = ({ titleId, isUnsure }: Entry) => titleId !== null && !isUnsure && !onReel.has(titleId)
  if (entries.some(isRemoved)) store(entries.map((entry) => (isRemoved(entry) ? { ...entry, titleId: null, errors: {} } : entry)))
}

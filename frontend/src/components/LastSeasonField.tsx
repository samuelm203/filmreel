import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import type { Season } from '@/lib/api'
import { startedSeasons } from '@/lib/seasons'

type Props = {
  id: string
  /** Null if they are not known, because what TMDB knew was deleted. */
  seasons: Season[] | null
  /** The season with which the Stretch begins. */
  first: number
  /** The latest one that leaves some for the next Stretch, if there is one. */
  limit?: number
  value: number | null
  /** What is recorded so far, if anything. It stays possible even if TMDB no longer lists it. */
  recorded?: number | null
  error?: string
  disabled?: boolean
  hint?: string
  onChange: (value: number | null) => void
}

/** Up to which season of a series the Owner has watched. */
export function LastSeasonField({ id, seasons, first, limit = Infinity, value, recorded, error, disabled, hint, onChange }: Props) {
  const field = {
    id,
    value: value ?? '',
    disabled,
    'aria-invalid': !!error,
    'aria-describedby': [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined,
  }
  const started = startedSeasons(seasons ?? [])
    .map(({ number }) => number)
    .filter((number) => number >= first && number <= limit)
  const numbers = recorded && !started.includes(recorded) ? [...started, recorded].sort((a, b) => a - b) : started
  // Once a season has started, only a Stretch recorded without one may stay so.
  const mayBeUnknown = recorded === null || numbers.length === 0
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>Last season watched{!seasons && ' (optional)'}</Label>
      {seasons ? (
        <NativeSelect {...field} className="w-full" onChange={(event) => onChange(Number(event.target.value) || null)}>
          {mayBeUnknown && (
            <NativeSelectOption value="">{numbers.length === 0 ? 'None has started airing' : 'Unknown'}</NativeSelectOption>
          )}
          {numbers.map((number) => (
            <NativeSelectOption key={number} value={number}>
              Season {number}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <Input
          {...field}
          inputMode="numeric"
          maxLength={3}
          onChange={(event) => onChange(Number(event.target.value.replace(/\D/g, '')) || null)}
        />
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

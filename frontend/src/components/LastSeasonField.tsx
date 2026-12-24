import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import type { Season } from '@/lib/api'
import { startedSeasons } from '@/lib/seasons'

type Props = {
  id: string
  seasons: Season[]
  value: number | null
  /** What is recorded so far, if anything. It stays possible even if TMDB no longer lists it. */
  recorded?: number | null
  error?: string
  disabled?: boolean
  onChange: (value: number | null) => void
}

/** Up to which season of a series the Owner has watched. */
export function LastSeasonField({ id, seasons, value, recorded, error, disabled, onChange }: Props) {
  const started = startedSeasons(seasons).map(({ number }) => number)
  const numbers = recorded && !started.includes(recorded) ? [...started, recorded] : started
  // Once a season has started, only a Viewing recorded without one may stay so.
  const mayBeUnknown = recorded === null || numbers.length === 0
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>Last season watched</Label>
      <NativeSelect
        id={id}
        className="w-full"
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value) || null)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        {mayBeUnknown && <NativeSelectOption value="">{numbers.length === 0 ? 'None has started airing' : 'Unknown'}</NativeSelectOption>}
        {numbers.map((number) => (
          <NativeSelectOption key={number} value={number}>
            Season {number}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error && (
        <p id={`${id}-error`} role="alert" className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

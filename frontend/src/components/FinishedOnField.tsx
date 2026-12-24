import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { FinishedOn } from '@/lib/finished-on'
import { today } from '@/lib/format'

type Props = {
  id: string
  value: FinishedOn
  error?: string
  optional?: boolean
  /** Whether a year will do. */
  mayBeYear?: boolean
  disabled?: boolean
  onChange: (value: FinishedOn) => void
}

export function FinishedOnField({ id, value: { text, onlyYear }, error, optional, mayBeYear, disabled, onChange }: Props) {
  const label = onlyYear ? 'Finished in' : 'Finished on'
  const input = {
    id,
    required: !optional,
    disabled,
    value: text,
    'aria-invalid': !!error,
    'aria-describedby': error ? `${id}-error` : undefined,
  }
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{optional ? `${label} (optional)` : label}</Label>
      {onlyYear ? (
        <Input
          {...input}
          key="year"
          inputMode="numeric"
          maxLength={4}
          placeholder={today().slice(0, 4)}
          onChange={(event) => onChange({ text: event.target.value, onlyYear })}
        />
      ) : (
        <Input
          {...input}
          key="date"
          type="date"
          max={today()}
          onChange={(event) => onChange({ text: event.target.value, onlyYear })}
        />
      )}
      {mayBeYear && (
        <label className="flex min-h-11 w-fit items-center gap-3">
          <input
            type="checkbox"
            checked={onlyYear}
            disabled={disabled}
            // The year of a date is kept, but a year makes no date.
            onChange={(event) => onChange({ text: event.target.checked ? text.slice(0, 4) : '', onlyYear: event.target.checked })}
            className="size-6 accent-current"
          />
          I only know the year
        </label>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

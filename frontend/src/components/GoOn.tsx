import { useRef, useState, type FormEvent, type RefObject } from 'react'
import { DateField } from '@/components/DateField'
import { OnlineButton } from '@/components/OnlineButton'
import { SavingError } from '@/components/SavingError'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { ApiError, goOn } from '@/lib/api'
import { formatNumbers, today } from '@/lib/format'
import { useIsDialogSaving, useTitleMutation } from '@/lib/title-mutation'

type Props = {
  titleId: number
  /** Of the series, for those who cannot see beside what the button stands. */
  name: string
  newSeasons: number[]
  size?: 'sm'
  /** Takes the focus when the button is gone, because there is no New Season any more. */
  fallback: RefObject<HTMLElement | null>
}

/** Lets the Owner go on with the latest finished Viewing of a series that has a New Season. */
export function GoOn({ titleId, name, newSeasons, size, fallback }: Props) {
  const [open, setOpen] = useState(false)
  const isSaving = useIsDialogSaving()
  const button = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog open={open} onOpenChange={(next) => !isSaving() && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <OnlineButton ref={button} size={size} aria-label={`Go on with ${name}`}>
          Go on
        </OnlineButton>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = button.current?.isConnected ? button.current : fallback.current
          target?.focus()
        }}
      >
        <GoOnForm titleId={titleId} newSeasons={newSeasons} close={() => setOpen(false)} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function GoOnForm({ titleId, newSeasons, close }: Pick<Props, 'titleId' | 'newSeasons'> & { close: () => void }) {
  const [startedOn, setStartedOn] = useState(today)
  const mutation = useTitleMutation(titleId, () => goOn(titleId, startedOn), close)
  const error = mutation.error instanceof ApiError ? mutation.error.fieldErrors.startedOn : undefined

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4">
      <AlertDialogHeader>
        <AlertDialogTitle>Go on with {formatNumbers(newSeasons)}</AlertDialogTitle>
        <AlertDialogDescription>
          This continues your latest viewing instead of starting a new one. Its rating is set aside and suggested again when you
          finish.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <DateField
        id="startedOn"
        label="Started on"
        value={startedOn}
        error={error}
        onChange={(value) => {
          setStartedOn(value)
          if (!mutation.isPending) mutation.reset()
        }}
      />
      {mutation.isError && !error && <SavingError error={mutation.error} />}
      <AlertDialogFooter>
        <AlertDialogCancel aria-disabled={mutation.isPending}>Cancel</AlertDialogCancel>
        <OnlineButton type="submit" busy={mutation.isPending}>
          Go on
        </OnlineButton>
      </AlertDialogFooter>
    </form>
  )
}

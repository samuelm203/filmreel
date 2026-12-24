import { ApiError } from '@/lib/api'

/** Says why a change to a Viewing or a Title was not saved. */
export function SavingError({ error, className = '' }: { error: Error; className?: string }) {
  return (
    <p role="alert" className={`problem ${className}`}>
      {errorText(error)}
    </p>
  )
}

function errorText(error: Error): string {
  const status = error instanceof ApiError ? error.status : null
  if (status === 401) return 'Your session has ended. Log in again in another tab, then try again.'
  if (status === 404) return 'This is no longer on the reel.'
  if (status === 409) return 'This does not fit the current state of the viewings. They may have changed in another tab.'
  return 'Saving failed. Check your connection and try again.'
}

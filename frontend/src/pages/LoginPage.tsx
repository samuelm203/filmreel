import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, useNavigate } from 'react-router'
import { Page, PageHeading } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, login } from '@/lib/api'
import { sessionQuery } from '@/lib/queries'

export function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useQuery(sessionQuery)
  const [password, setPassword] = useState('')
  const mutation = useMutation({
    mutationFn: login,
    onSuccess: async () => {
      await queryClient.invalidateQueries()
      await navigate('/', { replace: true })
    },
  })

  if (session.data?.owner) return <Navigate to="/" replace />

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate(password)
  }

  return (
    <Page>
      <PageHeading>Log in</PageHeading>
      <form onSubmit={submit} data-pond="calm" className="surface-pale mt-10 grid max-w-md gap-5 p-5 sm:p-7">
        <div className="grid gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={mutation.isError}
            aria-describedby={mutation.isError ? 'login-error' : undefined}
          />
          {mutation.isError && (
            <p id="login-error" role="alert" className="problem">
              {errorMessage(mutation.error)}
            </p>
          )}
        </div>
        <Button type="submit" disabled={mutation.isPending} className="justify-self-start">
          Log in
        </Button>
      </form>
    </Page>
  )
}

function errorMessage(error: Error): string {
  if (error instanceof ApiError && error.status === 401) return 'This password is not correct.'
  if (error instanceof ApiError && error.status === 429) {
    const minutes = Math.ceil((error.retryAfter ?? 900) / 60)
    return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
  }
  return 'Logging in failed. Check your connection and try again.'
}

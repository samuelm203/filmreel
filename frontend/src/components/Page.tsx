import type { ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { NavLink } from 'react-router'
import { Pond } from '@/components/Pond'
import { SchemePicker } from '@/components/SchemePicker'
import { ApiError, logout } from '@/lib/api'
import { useIsOwner } from '@/lib/queries'

/** Frame around every page: a pond with the content on it, and the footer. */
export function Page({ isHome = false, children }: { isHome?: boolean; children: ReactNode }) {
  const isOwner = useIsOwner()
  return (
    <div className="flex min-h-svh flex-col">
      <Pond>
        {isHome ? (
          <>
            <h1
              data-pond="calm"
              className="text-vivid w-max max-w-full pb-[0.12em] text-[clamp(4.5rem,21vw,6rem)] leading-[0.72] sm:text-[clamp(6rem,15vw,14.5rem)]"
            >
              {/* Without room, the f of this font runs into the dot of the i. */}
              <span className="tracking-[0.08em]">f</span>ilmreel
            </h1>
            <p data-pond="calm" className="on-water mt-6 w-max max-w-full">
              The series and films on my reel, in alphabetical order.
            </p>
          </>
        ) : (
          <div data-pond="calm" className="on-water w-max max-w-full">
            <NavigationLink to="/">filmreel</NavigationLink>
          </div>
        )}
        {children}
      </Pond>
      <footer className="surface-pale flex flex-wrap items-center justify-between gap-x-10 gap-y-2 px-[max(1rem,3vw)] py-6">
        <SchemePicker />
        {isOwner && <LogoutButton />}
      </footer>
    </div>
  )
}

function NavigationLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      end
      className="pixel-text flex min-h-11 items-center decoration-3 underline-offset-4 hover:underline aria-[current=page]:font-extrabold aria-[current=page]:underline"
    >
      {children}
    </NavLink>
  )
}

/** The heading of every page but the reel. */
export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1
      data-pond="calm"
      className="on-water mt-6 w-max max-w-full pb-[0.12em] text-[clamp(3rem,15vw,4.5rem)] leading-[0.84] text-balance sm:text-[clamp(4.5rem,8.4vw,8rem)]"
    >
      {children}
    </h1>
  )
}

function LogoutButton() {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async () => {
      try {
        await logout()
      } catch (error) {
        // The session had already ended, which is what we want.
        if (!(error instanceof ApiError && error.status === 401)) throw error
      }
    },
    // Drop everything loaded as the Owner, so nothing private stays on a shared device.
    onSuccess: () => queryClient.resetQueries(),
  })

  return (
    <div className="flex flex-wrap items-center gap-x-4">
      {mutation.isError && (
        <p role="alert" className="problem">
          Logging out failed.
        </p>
      )}
      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
        className="pixel-text min-h-11 disabled:opacity-60 decoration-3 underline-offset-4 hover:underline"
      >
        Log out
      </button>
    </div>
  )
}

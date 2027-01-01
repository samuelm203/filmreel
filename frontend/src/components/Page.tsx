import { useRef, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { NavLink } from 'react-router'
import { BackToProjects } from '@/components/BackToProjects'
import { Pond } from '@/components/Pond'
import { SchemePicker } from '@/components/SchemePicker'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { ApiError, logout } from '@/lib/api'
import { discardEntries, useEntries } from '@/lib/entries'
import { focusHeading, useHeading } from '@/lib/heading'
import { announceLogout } from '@/lib/logout'
import { useIsOwner } from '@/lib/queries'

/** Frame around every page: a pond with the content on it, and the footer. */
export function Page({ isHome = false, children }: { isHome?: boolean; children: ReactNode }) {
  const isOwner = useIsOwner()
  const heading = useHeading()
  return (
    <div className="flex min-h-svh flex-col">
      <Pond>
        {isHome ? (
          <>
            {/* The large letters below reach beyond their line, and would take its clicks. */}
            <div data-pond="calm" className="on-water relative z-10 mb-4 w-max max-w-full empty:hidden">
              <BackToProjects />
            </div>
            <h1
              ref={heading}
              tabIndex={-1}
              data-pond="calm"
              className="text-vivid w-max max-w-full pb-[0.12em] text-[clamp(min(4.5rem,23vw),21vw,6rem)] outline-none leading-[0.72] sm:text-[clamp(6rem,15vw,14.5rem)]"
            >
              {/* Without room, the f of this font runs into the dot of the i. */}
              <span className="tracking-[0.08em]">f</span>ilmreel
            </h1>
            <div data-pond="calm" className="on-water mt-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-2">
              <p>The series and films on my reel, in alphabetical order.</p>
              {isOwner && <Navigation />}
            </div>
          </>
        ) : (
          <div data-pond="calm" className="on-water w-max max-w-full">
            <div className="flex flex-wrap gap-x-10">
              <BackToProjects />
              {isOwner ? <Navigation /> : <NavigationLink to="/">filmreel</NavigationLink>}
            </div>
          </div>
        )}
        {children}
      </Pond>
      <footer className="surface-pale flex flex-wrap items-center justify-between gap-x-10 gap-y-2 px-[max(1rem,3vw)] py-6">
        <SchemePicker />
        <div className="flex flex-wrap items-center gap-x-6">
          <NavigationLink to="/credits">Credits</NavigationLink>
          {isOwner && <LogoutButton />}
        </div>
      </footer>
    </div>
  )
}

function Navigation() {
  return (
    <nav aria-label="Site" className="flex flex-wrap gap-x-6">
      <NavigationLink to="/">Reel</NavigationLink>
      <NavigationLink to="/titles/new">Add title</NavigationLink>
      <NavigationLink to="/statistics">Statistics</NavigationLink>
    </nav>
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
export function PageHeading({ children }: { children: string }) {
  const heading = useHeading(children)
  return (
    <h1
      ref={heading}
      tabIndex={-1}
      data-pond="calm"
      className="on-water mt-6 w-max max-w-full pb-[0.12em] outline-none text-[clamp(3rem,15vw,4.5rem)] leading-[0.84] text-balance sm:text-[clamp(4.5rem,8.4vw,8rem)]"
    >
      {children}
    </h1>
  )
}

/** Message in place of the content, such as an error. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="alert" data-pond="calm" className="on-water mt-16 grid w-max max-w-full justify-items-start gap-6">
      <p className="font-heading text-5xl leading-[0.9] font-bold">{title}</p>
      {children}
    </div>
  )
}

function LogoutButton() {
  const entries = useEntries()
  const [isAsking, setIsAsking] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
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
    onSuccess: async () => {
      setIsAsking(false)
      discardEntries()
      announceLogout()
      await queryClient.resetQueries()
      focusHeading()
    },
  })

  return (
    <div className="flex flex-wrap items-center gap-x-4">
      {mutation.isError && !isAsking && (
        <p role="alert" className="problem">
          Logging out failed.
        </p>
      )}
      <button
        ref={button}
        type="button"
        aria-disabled={mutation.isPending}
        onClick={() => !mutation.isPending && (entries.length > 0 ? setIsAsking(true) : mutation.mutate())}
        className="pixel-text min-h-11 aria-disabled:cursor-default aria-disabled:opacity-60 decoration-3 underline-offset-4 hover:underline"
      >
        Log out
      </button>
      <AlertDialog open={isAsking} onOpenChange={(next) => !mutation.isPending && setIsAsking(next)}>
        <AlertDialogContent onCloseAutoFocus={() => button.current?.focus()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Log out anyway?</AlertDialogTitle>
            <AlertDialogDescription>
              {entries.length === 1 ? '1 title on your list has' : `${entries.length} titles on your list have`} not been saved yet.
              Logging out deletes {entries.length === 1 ? 'it' : 'them'} from this device.
            </AlertDialogDescription>
            {mutation.isError && (
              <p role="alert" className="problem">
                Logging out failed.
              </p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel aria-disabled={mutation.isPending}>Stay logged in</AlertDialogCancel>
            <Button busy={mutation.isPending} onClick={() => mutation.mutate()}>
              Log out
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

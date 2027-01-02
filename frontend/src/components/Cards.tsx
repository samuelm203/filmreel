import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { cn } from 'cn'
import { Link } from 'react-router'
import { useHeading } from '@/lib/heading'

export type Card = { name: string; surface: string; content: ReactNode }

/** Which share of a card, from the left, leads back when it is tapped. */
const BACK = 1 / 3

/** Where keys belong to what is being typed or chosen. */
const TYPING = 'input, textarea, select, [role=alertdialog]'

/** Cards over the whole window, one after the other. Tapping the right of one leads on and the left back, as do the arrow keys. */
export function Cards({ title, cards, closeTo }: { title: string; cards: Card[]; closeTo: string }) {
  const [{ index, before }, setPlace] = useState<{ index: number; before: number | null }>({ index: 0, before: null })
  const heading = useHeading(title)
  const last = cards.length - 1
  // There may be fewer since, when something was changed on another device.
  const shown = Math.min(index, last)
  const card = cards[shown]

  const move = (by: 1 | -1) =>
    setPlace((place) => {
      const from = Math.min(place.index, last)
      const to = from + by
      return to < 0 || to > last ? place : { index: to, before: from }
    })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest(TYPING)) return
      if (event.key === 'ArrowRight') move(1)
      if (event.key === 'ArrowLeft') move(-1)
    }
    addEventListener('keydown', onKeyDown)
    return () => removeEventListener('keydown', onKeyDown)
  })

  function onTap(event: MouseEvent<HTMLElement>) {
    if ((event.target as Element).closest('a, button')) return
    const { left, width } = event.currentTarget.getBoundingClientRect()
    move(event.clientX < left + width * BACK ? -1 : 1)
  }

  return (
    <div data-page className="flex h-dvh min-h-72 flex-col">
      <header data-block className="surface-deep flex items-center gap-x-5 pl-[max(1.1rem,2.6vw)]">
        <h1 ref={heading} tabIndex={-1} className="sr-only">
          {title}
        </h1>
        <div aria-hidden className="flex flex-1 gap-1.5">
          {cards.map(({ name }, number) => (
            <span key={name} className={cn('h-1.5 flex-1 bg-current', number > shown && 'opacity-30')} />
          ))}
        </div>
        <Link
          to={closeTo}
          aria-label="Close"
          className="grid size-12 shrink-0 place-items-center focus-visible:outline-offset-[-0.4rem] sm:mr-3"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-4">
            <path d="M4 4l16 16M20 4L4 20" />
          </svg>
        </Link>
      </header>
      {/* The buttons below do the same for who does not tap. */}
      <main
        data-block
        onClick={onTap}
        className={cn(
          'relative min-h-0 flex-1 cursor-pointer touch-manipulation overflow-hidden select-none',
          // The new card glides over the colour of the one before.
          cards[before ?? shown]?.surface ?? card.surface,
        )}
      >
        <div aria-live="polite" className="contents">
          <section
            key={shown}
            className={cn(
              'absolute inset-0 overflow-y-auto',
              card.surface,
              before !== null &&
                'duration-400 ease-[cubic-bezier(0.5,0,0.2,1)] motion-safe:animate-in ' +
                  (before < shown ? 'slide-in-from-right' : 'slide-in-from-left'),
            )}
          >
            <div className="block-space flex min-h-full flex-col gap-[max(1.5rem,3vh)]">
              <h2 className="lead-text relative z-10">{card.name}</h2>
              <div className="flex flex-1 flex-col justify-center gap-[max(1.75rem,4vh)]">{card.content}</div>
            </div>
          </section>
        </div>
      </main>
      <nav
        aria-label="Cards"
        data-block
        className="surface-deep flex items-center justify-between px-[max(1.1rem,2.6vw)] pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
      >
        <MoveButton isAtEnd={shown === 0} onClick={() => move(-1)}>
          Back
        </MoveButton>
        <p className="text-sm tabular-nums">
          <span className="sr-only">Card </span>
          {shown + 1} of {cards.length}
        </p>
        <MoveButton isAtEnd={shown === last} onClick={() => move(1)}>
          Next
        </MoveButton>
      </nav>
    </div>
  )
}

/** Stays at the end, so that it keeps the keyboard focus. */
function MoveButton({ isAtEnd, onClick, children }: { isAtEnd: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-disabled={isAtEnd}
      onClick={onClick}
      className="link-text min-h-11 min-w-11 underline-offset-4 aria-disabled:cursor-default aria-disabled:opacity-40 not-aria-disabled:hover:underline"
    >
      {children}
    </button>
  )
}

/** What a card says in big, with what it is about above and more about it below. */
export function Figure({ label, value, more, isText = false }: { label: string; value: string; more?: ReactNode; isText?: boolean }) {
  return (
    <div className="@container grid gap-2">
      <p>{label}</p>
      <p
        className={cn(
          'font-extrabold wrap-anywhere [font-stretch:112%]',
          isText
            ? 'line-clamp-4 pb-[0.15em] text-[clamp(1.5rem,7cqi,3.5rem)] leading-[1.05] tracking-[-0.075em]'
            : 'text-[clamp(3rem,18cqi,9rem)] leading-none tracking-[-0.09em]',
        )}
      >
        {value}
      </p>
      {more && <p className="text-base">{more}</p>}
    </div>
  )
}

import { useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { GoOn } from '@/components/GoOn'
import type { ReelTitle } from '@/lib/api'
import { displayName, formatNumbers } from '@/lib/format'

/** What the Owner should know before looking at the reel: New Seasons, and Titles that need a name. Visitors are told neither. */
export function ReelNews({ titles }: { titles: ReelTitle[] }) {
  const container = useRef<HTMLDivElement>(null)
  const withNewSeason = titles.filter(({ newSeasons }) => newSeasons)
  const nameless = titles.filter(({ name, gone, ownName }) => name === null || (gone && !ownName))
  return (
    // Stays when it is empty, to take the focus once the last New Season is gone.
    <div ref={container} tabIndex={-1} className="grid items-start gap-8 outline-none not-empty:mt-10 lg:grid-cols-2">
      {withNewSeason.length > 0 && (
        <NewsSection title={withNewSeason.length === 1 ? 'New season' : 'New seasons'}>
          {withNewSeason.map((series) => (
            <li key={series.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0 flex-[1_1_9rem]">
                <TitleLink title={series} />
                <p className="text-sm">{formatNumbers(series.newSeasons!)}</p>
              </div>
              <GoOn titleId={series.id} name={displayName(series)} newSeasons={series.newSeasons!} size="sm" fallback={container} />
            </li>
          ))}
        </NewsSection>
      )}
      {nameless.length > 0 && (
        <NewsSection title="In need of a name">
          {nameless.map((title) => (
            <li key={title.id} className="py-3">
              <TitleLink title={title} />
              <p className="text-sm">
                {title.gone && 'TMDB no longer has it. '}
                {title.name === null ? "Visitors don't see it until it has a name." : 'Give it a name of your own, which stays.'}
              </p>
            </li>
          ))}
        </NewsSection>
      )}
    </div>
  )
}

function NewsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section data-pond="calm" className="surface-soft min-w-0 p-5 sm:p-7">
      <h2 className="text-[clamp(2.5rem,4.4vw,4.25rem)]">{title}</h2>
      <ul className="mt-2 divide-y-2 divide-current/35">{children}</ul>
    </section>
  )
}

const TitleLink = ({ title }: { title: ReelTitle }) => (
  <Link
    to={`/titles/${title.id}`}
    className="font-heading inline-block py-1 text-2xl leading-none font-bold underline decoration-2 underline-offset-4 wrap-anywhere hover:decoration-4"
  >
    {displayName(title)}
  </Link>
)

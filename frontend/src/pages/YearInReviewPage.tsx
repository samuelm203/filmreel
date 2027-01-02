import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useParams } from 'react-router'
import { Cards, Figure, type Card } from '@/components/Cards'
import { Filling } from '@/components/Filling'
import { Loading, Notice, Page } from '@/components/Page'
import { Poster } from '@/components/Poster'
import { Stars } from '@/components/Rating'
import { Button } from '@/components/ui/button'
import type { Kind, YearInReview } from '@/lib/api'
import { compare, displayName, formatHours, formatMinutes, formatMonth, formatSeasons } from '@/lib/format'
import { isNotFound, isUnauthorized, sessionQuery, yearQuery } from '@/lib/queries'

export function YearInReviewPage() {
  const { year = '' } = useParams()
  const session = useQuery(sessionQuery)
  const review = useQuery({ ...yearQuery(year), enabled: session.data?.owner ?? false })

  if (session.data?.owner === false) return <Navigate to="/" replace />
  if (isUnauthorized(review.error)) {
    return (
      <Problem title="Your session has ended">
        <Link to="/login">Log in</Link>
      </Problem>
    )
  }
  if (review.data) return <Cards key={year} title={`${year} in review`} cards={cardsOf(review.data)} closeTo="/statistics" />
  if (isNotFound(review.error)) {
    return (
      <Problem title="There is no review of this year">
        <Link to="/statistics">To the statistics</Link>
      </Problem>
    )
  }
  if (review.isError || session.isError) {
    return (
      <Problem title="The year could not be loaded">
        <button type="button" onClick={() => (session.isError ? session.refetch() : review.refetch())}>
          Try again
        </button>
      </Problem>
    )
  }
  return (
    <Page>
      <Loading />
    </Page>
  )
}

const Problem = ({ title, children }: { title: string; children: ReactNode }) => (
  <Page>
    <Notice title={title}>
      <Button variant="outline" asChild>
        {children}
      </Button>
    </Notice>
  </Page>
)

const kindName = (kind: Kind, count: number) => (kind === 'film' && count !== 1 ? 'films' : kind)

/** Leaves out the cards that would have nothing to say. */
function cardsOf(review: YearInReview): Card[] {
  const { year, soFar, goals, favourites, longestFilm, longestSeries, busiestMonth } = review
  const cards: (Card | false)[] = [
    {
      name: 'Year in review',
      surface: 'surface-vivid',
      content: (
        <div className="@container">
          <p className="text-[36cqi] leading-none font-extrabold tracking-[-0.1em] [font-stretch:112%] min-[900px]:text-[min(36cqi,60svh)]">
            {year}
          </p>
          {soFar && <p className="lead-text mt-4">So far</p>}
        </div>
      ),
    },
    { name: 'In numbers', surface: 'surface-pale', content: <Numbers review={review} /> },
    goals.length > 0 && {
      name: goals.length === 1 ? 'Yearly goal' : 'Yearly goals',
      surface: 'surface-soft',
      content: <GoalsCard review={review} />,
    },
    favourites.length > 0 && {
      name: favourites.length === 1 ? 'Favourite' : 'Favourites',
      surface: 'surface-vivid',
      content: <Favourites titles={favourites} />,
    },
    (longestFilm !== null || longestSeries !== null || busiestMonth !== null) && {
      name: 'What stood out',
      surface: 'surface-pale',
      content: (
        <>
          {longestFilm && (
            <Figure isText label="Longest film" value={displayName(longestFilm)} more={formatMinutes(longestFilm.minutes)} />
          )}
          {longestSeries && (
            <Figure
              isText
              label="Series with the most hours"
              value={displayName(longestSeries)}
              more={`About ${formatHours(longestSeries.minutes)}`}
            />
          )}
          {busiestMonth && (
            <Figure isText label="Strongest month" value={formatMonth(busiestMonth.month)} more={`${busiestMonth.titles} titles`} />
          )}
        </>
      ),
    },
    { name: 'All series and films', surface: 'surface-soft', content: <Overview {...review} /> },
  ]
  return cards.filter((card) => card !== false)
}

function Numbers({ review }: { review: YearInReview }) {
  const { year, minutes, incomplete, before } = review
  const counts = (['series', 'film'] as const).map((kind) => ({
    kind,
    count: countOf(review, kind),
    before: before && (kind === 'film' ? before.films : before.series),
  }))
  return (
    <>
      {/* In a year with new seasons only, nothing was finished for the first time. */}
      {counts.some(({ count }) => count > 0) && (
        <div className="grid gap-[max(1.75rem,4vh)] md:grid-cols-2">
          {counts
            .filter(({ count, before }) => count > 0 || before)
            .map(({ kind, count, before }) => (
              <Figure
                key={kind}
                label={`${kindName(kind, count)} finished`}
                value={String(count)}
                more={before !== null && compare(count, before, year - 1)}
              />
            ))}
        </div>
      )}
      {minutes > 0 && (
        <p className="lead-text">
          {incomplete ? 'At least' : 'About'} {formatHours(minutes)}
        </p>
      )}
    </>
  )
}

const countOf = ({ series, films }: YearInReview, kind: Kind) => (kind === 'film' ? films : series)

/** One goal fills the card, and two share it. */
function GoalsCard({ review }: { review: YearInReview }) {
  const { year, soFar, goals } = review
  return (
    // Goes to the edges of the card, whose padding it takes over.
    <div className="-mx-[max(1.1rem,2.6vw)] -mb-[max(1.25rem,2.6vw)] grid flex-1 auto-rows-fr divide-y-3 border-t-3 md:auto-cols-fr md:grid-flow-col md:divide-x-3 md:divide-y-0">
      {goals.map(({ kind, viewings }) => {
        const count = countOf(review, kind)
        return (
          <div key={kind} className="block-space relative flex flex-col justify-center">
            <Filling share={count / viewings} />
            <div className="relative">
              <Figure
                label={`${kindName(kind, viewings)} in ${year}`}
                value={`${count} of ${viewings}`}
                more={count >= viewings ? 'Goal reached' : `${viewings - count} ${soFar ? 'to go' : 'short of the goal'}`}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

const Favourites = ({ titles }: { titles: YearInReview['favourites'] }) => (
  // Not higher than the window, so that the names are seen as well.
  <ul className="grid max-w-[max(18rem,110svh)] grid-cols-3 gap-x-[max(0.75rem,2.6vw)]">
    {titles.map((title) => (
      <li key={title.id} className="min-w-0">
        <Poster {...title} />
        <p className="strong-text mt-3 line-clamp-3 text-[max(0.9rem,min(1.5vw,1.75rem))] leading-[1.1] wrap-anywhere">
          {displayName(title)}
        </p>
        {title.rating && <Stars rating={title.rating} className="mt-2 gap-0.5 max-sm:[&>svg]:size-3" />}
      </li>
    ))}
  </ul>
)

const Overview = ({ year, months }: YearInReview) => (
  <div className="grid flex-1 content-start gap-7">
    {months.map(({ month, titles }) => (
      <section key={month}>
        <h3 className="mb-3">{month === null ? `Some time in ${year}` : formatMonth(month)}</h3>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(4.5rem,100%),1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]">
          {titles.map((title, place) => (
            // A Title may have been finished twice.
            <li key={`${title.id}-${place}`}>
              <Link to={`/titles/${title.id}`} className="block">
                <Poster {...title} />
                <span className="sr-only">{displayName(title)}</span>
                {/* Tells New Seasons from the first ones. */}
                {title.firstSeason !== null && title.firstSeason > 1 && (
                  <span className="mt-1 block text-xs">{formatSeasons({ ...title, finishedOn: String(year) })}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
)

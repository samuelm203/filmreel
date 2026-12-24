import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { GoalSection } from '@/components/Goals'
import { OwnerPage } from '@/components/OwnerPage'
import { Notice, PageHeading } from '@/components/Page'
import { Button } from '@/components/ui/button'
import type { Kind, Statistics, YearTotals } from '@/lib/api'
import { isUnauthorized, statisticsQuery, useGoals } from '@/lib/queries'

export function StatisticsPage() {
  return (
    <OwnerPage>
      <LoadedStatistics />
    </OwnerPage>
  )
}

function LoadedStatistics() {
  const { data, error, refetch } = useQuery(statisticsQuery)
  if (isUnauthorized(error)) {
    return (
      <Notice title="Your session has ended">
        <Button variant="outline" asChild>
          <Link to="/login">Log in</Link>
        </Button>
      </Notice>
    )
  }
  if (data) {
    return (
      <>
        <PageHeading>Statistics</PageHeading>
        <GoalSection className="mt-12 max-w-4xl" />
        <Years statistics={data} />
      </>
    )
  }
  return (
    error && (
      <Notice title="The statistics could not be loaded">
        <Button variant="outline" onClick={() => refetch()}>
          Try again
        </Button>
      </Notice>
    )
  )
}

function Years({ statistics: { years: finishedYears, leftOut, partlyLeftOut } }: { statistics: Statistics }) {
  const { goals = [], thisYear = 0 } = useGoals().data ?? {}
  // A year with a goal stays visible, even if nothing was finished in it.
  const goalYears = [...new Set(goals.map(({ year }) => year))].filter((year) => finishedYears.every((finished) => finished.year !== year))
  const years = [
    ...finishedYears,
    ...goalYears.map((year) => ({ year, series: 0, films: 0, minutes: 0, incomplete: false })),
  ].sort((one, other) => other.year - one.year)
  const most = Math.max(1, ...years.flatMap(({ series, films }) => [series, films]))
  const goalOf = (year: number, kind: Kind) => goals.find((goal) => goal.year === year && goal.kind === kind)?.viewings

  return (
    <section data-pond="calm" className="surface-pale mt-7 max-w-4xl p-5 sm:p-7">
      <h2 className="text-[clamp(2.5rem,4.4vw,4.25rem)]">By year</h2>
      {years.length === 0 ? (
        <p className="mt-4">Nothing yet. Finish a series or a film.</p>
      ) : (
        <ol className="mt-3 divide-y-2 divide-current/35">
          {years.map((totals) => (
            <li key={totals.year} className="grid gap-x-8 gap-y-3 py-5 sm:grid-cols-[8.5rem_1fr]">
              <div className="flex items-baseline justify-between gap-4 sm:flex-col sm:justify-start sm:gap-2">
                <h3 className="text-[2.2rem] tabular-nums">{totals.year}</h3>
                <p className="font-heading text-2xl leading-none font-semibold">
                  <Hours {...totals} />
                </p>
              </div>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-[min(0.75rem,2vw)] gap-y-2">
                <Bar label="Series" count={totals.series} most={most} goal={goalOf(totals.year, 'series')} fill="bg-current" />
                <Bar label="Films" count={totals.films} most={most} goal={goalOf(totals.year, 'film')} fill="bg-vivid" />
              </dl>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 grid max-w-2xl gap-2 text-sm">
        {goals.some(({ year }) => year <= thisYear) && <p>The number after the slash is the goal of that year.</p>}
        <p>
          A series or film counts in the year you first finished it, and again each time you watch it again. Hours are an estimate from
          the runtimes TMDB lists today. Those of new seasons count in the year you finished them.
        </p>
        {leftOut > 0 && (
          <p>
            {titles(leftOut)} left out of the hours, because {leftOut === 1 ? 'its' : 'their'} runtimes, or the seasons watched, are
            unknown.
          </p>
        )}
        {partlyLeftOut > 0 && <p>{titles(partlyLeftOut)} only partly in the hours, because some runtimes or seasons are unknown.</p>}
        {years.some(({ incomplete, minutes }) => incomplete && minutes > 0) && <p>A plus after the hours means that it was more.</p>}
      </div>
    </section>
  )
}

const titles = (count: number) => (count === 1 ? '1 title is' : `${count} titles are`)

/** The estimated time of a year. Whole hours are enough, except for less than one. */
function Hours({ minutes, incomplete }: YearTotals) {
  if (minutes === 0) return incomplete ? 'hours unknown' : null
  return (
    <>
      {minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`}
      {incomplete && (
        <>
          <span aria-hidden>+</span>
          <span className="sr-only"> or more</span>
        </>
      )}
    </>
  )
}

/** One kind in one year. The outline tells the bars from the ground where the two colours are too close. */
function Bar({ label, count, most, goal, fill }: { label: string; count: number; most: number; goal?: number; fill: string }) {
  return (
    <div className="col-span-full grid grid-cols-subgrid items-center">
      <dt>{label}</dt>
      <dd className="contents">
        <div aria-hidden>
          {count > 0 && <div className={`h-6 min-w-2 border-3 ${fill}`} style={{ width: `${(count / most) * 100}%` }} />}
        </div>
        <p className="font-heading min-w-9 text-right text-[1.7rem] leading-none font-semibold whitespace-nowrap tabular-nums">
          {count}
          {goal !== undefined && (
            <>
              <span className="sr-only"> of a goal of </span>
              <span aria-hidden>/</span>
              {goal}
            </>
          )}
        </p>
      </dd>
    </div>
  )
}

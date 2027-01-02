import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ReelGoals } from '@/components/Goals'
import { LookBack } from '@/components/LookBack'
import { Loading, Notice, Page } from '@/components/Page'
import { Poster } from '@/components/Poster'
import { Stars } from '@/components/Rating'
import { ReelNews } from '@/components/ReelNews'
import { StatusLabel } from '@/components/StatusLabel'
import { Button } from '@/components/ui/button'
import type { ReelTitle } from '@/lib/api'
import { displayName } from '@/lib/format'
import { reelQuery } from '@/lib/queries'

export function ReelPage() {
  const reel = useQuery(reelQuery)
  return (
    <Page
      isHome
      aside={
        <>
          <ReelGoals />
          <LookBack />
        </>
      }
    >
      {reel.data ? (
        <>
          <ReelNews titles={reel.data} />
          <div data-block className="surface-pale block-space">
            <Titles titles={reel.data} />
          </div>
        </>
      ) : reel.isError ? (
        <Notice title="The reel could not be loaded">
          <Button onClick={() => reel.refetch()}>Try again</Button>
        </Notice>
      ) : (
        <Loading />
      )}
    </Page>
  )
}

function Titles({ titles }: { titles: ReelTitle[] }) {
  if (titles.length === 0) return <EmptyReel />
  return (
    <ul className="grid grid-cols-2 max-[11rem]:grid-cols-1 gap-x-[max(1.1rem,2.6vw)] gap-y-[max(2rem,3.4vw)] min-[560px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1600px]:grid-cols-5 min-[2100px]:grid-cols-6">
      {titles.map((title) => (
        <li key={title.id} className="min-w-0">
          {/* Only the Owner is told the status, and only the Owner can open a Title. */}
          {title.status ? (
            <Link to={`/titles/${title.id}`} className="group block outline-offset-8">
              <Tile title={title} />
            </Link>
          ) : (
            <Tile title={title} />
          )}
        </li>
      ))}
    </ul>
  )
}

function Tile({ title }: { title: ReelTitle }) {
  return (
    <>
      <Poster {...title} />
      <div className="mt-3.5 grid gap-1">
        <h2 className="line-clamp-3 text-[max(1.05rem,min(1.5vw,1.75rem))] leading-[1.1] wrap-anywhere group-hover:underline">
          {displayName(title)}
        </h2>
        {title.status && <StatusLabel status={title.status} />}
        {title.rating && <Stars rating={title.rating} />}
      </div>
    </>
  )
}

function EmptyReel() {
  return (
    <div>
      <p className="lead-text">The reel is still empty</p>
      <p className="mt-4">Titles will appear here once the first one is added.</p>
    </div>
  )
}

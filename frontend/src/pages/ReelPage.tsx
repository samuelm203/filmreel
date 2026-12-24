import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ReelGoals } from '@/components/Goals'
import { Notice, Page } from '@/components/Page'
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
    <Page isHome>
      <ReelGoals />
      {reel.data ? (
        <>
          <ReelNews titles={reel.data} />
          <Titles titles={reel.data} />
        </>
      ) : (
        reel.isError && (
          <Notice title="The reel could not be loaded">
            <Button onClick={() => reel.refetch()}>Try again</Button>
          </Notice>
        )
      )}
    </Page>
  )
}

function Titles({ titles }: { titles: ReelTitle[] }) {
  if (titles.length === 0) return <EmptyReel />
  return (
    <ul className="mt-[clamp(3rem,6vw,5.5rem)] grid grid-cols-2 gap-x-[clamp(1.75rem,6.5vw,7rem)] gap-y-[clamp(3rem,6vw,6rem)] min-[560px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1600px]:grid-cols-5 min-[2100px]:grid-cols-6">
      {titles.map((title) => (
        // Koi may pass below a Title.
        <li key={title.id} data-pond="name" className="min-w-0 even:translate-y-[clamp(1.25rem,3vw,2.75rem)]">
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
      <Poster {...title} className="transition-transform duration-300 group-hover:-translate-y-1.5 motion-reduce:transition-none" />
      {/* Koi swim below this as well, so it covers the water. */}
      <div className="surface-deep mt-5 -ml-2 grid w-fit max-w-[calc(100%+0.5rem)] gap-1.5 px-2 py-1.5">
        <h2 className="line-clamp-3 text-[clamp(1.75rem,2.4vw,2.4rem)] leading-[0.95] wrap-anywhere group-hover:underline">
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
    <div data-pond="calm" className="on-water mt-20 w-max max-w-full">
      <p className="font-heading text-5xl leading-[0.9] font-bold">The reel is still empty</p>
      <p className="mt-4">Titles will appear here once the first one is added.</p>
    </div>
  )
}

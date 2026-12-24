import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice, Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import type { ReelTitle } from '@/lib/api'
import { reelQuery, useIsOwner } from '@/lib/queries'

export function ReelPage() {
  const reel = useQuery(reelQuery)
  return (
    <Page isHome>
      {reel.data ? (
        <Titles titles={reel.data} />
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
  const isOwner = useIsOwner()
  if (titles.length === 0) return <EmptyReel />
  return (
    <ul data-pond="calm" className="on-water mt-20 grid w-max max-w-full gap-2">
      {titles.map(({ id, name }) => (
        <li key={id} className="pixel-text wrap-anywhere">
          {/* Only the Owner can open a Title. */}
          {isOwner ? (
            <Link to={`/titles/${id}`} className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4 hover:decoration-4">
              {name}
            </Link>
          ) : (
            name
          )}
        </li>
      ))}
    </ul>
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

import { Page } from '@/components/Page'

export function ReelPage() {
  return (
    <Page isHome>
      <EmptyReel />
    </Page>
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

import { Link } from 'react-router'
import { Page, PageHeading } from '@/components/Page'
import { Button } from '@/components/ui/button'

/** For addresses that do not exist. The server answers them with the status 404, see Frontend.kt. */
export function NotFoundPage() {
  return (
    <Page>
      <PageHeading title="There is no page at this address" />
      <div data-block className="surface-pale block-space">
        <Button variant="outline" asChild>
          <Link to="/">Back to the reel</Link>
        </Button>
      </div>
    </Page>
  )
}

import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate } from 'react-router'
import { Notice, Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { sessionQuery } from '@/lib/queries'

/** Sends Visitors to the reel. The API would refuse them anyway. */
export function OwnerPage({ children }: { children: ReactNode }) {
  const session = useQuery(sessionQuery)
  // Once open, the page stays when the session ends by itself, so nothing typed is lost. Logging out clears the data.
  const [isOpen, setIsOpen] = useState(false)
  if (session.data?.owner && !isOpen) setIsOpen(true)
  if (!session.data && isOpen) setIsOpen(false)

  if (session.data && !session.data.owner && !isOpen) return <Navigate to="/" replace />
  return (
    <Page>
      {session.data
        ? children
        : session.isError && (
            <Notice title="The page could not be loaded">
              <Button variant="outline" onClick={() => session.refetch()}>
                Try again
              </Button>
            </Notice>
          )}
    </Page>
  )
}

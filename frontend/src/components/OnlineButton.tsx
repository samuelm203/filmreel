import type { ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import { useIsOffline } from '@/lib/connection'

/** A button for what only works with a connection. */
export function OnlineButton({ disabled, ...props }: ComponentProps<typeof Button>) {
  const isOffline = useIsOffline()
  return <Button disabled={disabled || isOffline} {...props} />
}

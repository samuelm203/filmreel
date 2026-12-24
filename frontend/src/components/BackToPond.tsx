import type { MouseEvent } from 'react'
import { cameFromPond, dive, POND } from '@/departure'

/** Leads back to samuelming.ch, for whoever dived in from there. */
export function BackToPond() {
  if (!cameFromPond()) return null

  function leave(event: MouseEvent<HTMLAnchorElement>) {
    // These open the page in another tab or window, so this one stays as it is.
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    // A key press has no place, so the ring starts at the link.
    dive(event.detail ? { x: event.clientX, y: event.clientY } : { x: left + width / 2, y: top + height / 2 })
  }

  return (
    <a
      href={POND}
      onClick={leave}
      className="pixel-text flex min-h-11 w-max items-center gap-2 decoration-3 underline-offset-4 hover:underline"
    >
      <svg aria-hidden viewBox="0 0 7 7" shapeRendering="crispEdges" fill="currentColor" className="size-3.5">
        <path d="M3 0h1v1h-1zM2 1h1v1h-1zM1 2h1v1h-1zM0 3h7v1h-7zM1 4h1v1h-1zM2 5h1v1h-1zM3 6h1v1h-1z" />
      </svg>
      Back to pond
    </a>
  )
}

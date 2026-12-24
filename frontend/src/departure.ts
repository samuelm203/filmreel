import { currentScheme } from '@/lib/scheme'
import { schemeColours } from '@/pond/scheme-colours'
import { WaterRing } from '@/pond/water-ring'

/** How long the ring takes to cover the window, in ms. */
const DURATION = 1100

/** If samuelming.ch has not come by then, in ms, this page is shown again. */
const PATIENCE = 10_000

/** The pond on samuelming.ch. */
export const POND = 'https://www.samuelming.ch/#projects'

/** Whether this tab came here by a dive from samuelming.ch. The script in index.html keeps track of that. */
export const cameFromPond = () => 'fromPond' in document.documentElement.dataset

/** Tells samuelming.ch where the visitor comes from and in which colours. The script in its index.html reads that. */
function address() {
  const target = new URL(POND)
  target.hash = String(new URLSearchParams({ from: 'filmreel', scheme: currentScheme() }))
  return target.href
}

let isDiving = false

/**
 * Dives back to the pond on samuelming.ch: a ring of water spreads from the point until only calm water is left, and
 * the other page comes up from it. The point is in px, seen from the upper left corner of the window.
 */
export function dive(centre: { x: number; y: number }) {
  if (isDiving) return
  const canvas = document.createElement('canvas')
  const context = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : canvas.getContext('2d')
  if (!context) {
    location.assign(address())
    return
  }
  isDiving = true
  canvas.ariaHidden = 'true'
  canvas.className = 'dive-water'
  document.body.append(canvas)
  const ring = new WaterRing(context, centre, schemeColours(canvas))

  let patience: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  const surface = () => {
    cancelAnimationFrame(frame)
    clearTimeout(patience)
    removeEventListener('pagehide', surface)
    canvas.remove()
    isDiving = false
  }
  // The browser may keep this page and show it again when the visitor goes back.
  addEventListener('pagehide', surface)

  let start: number | undefined
  const spread = (now: number) => {
    start ??= now
    const share = Math.min(1, (now - start) / DURATION)
    ring.flood(ring.floodReach * share)
    if (share < 1) {
      frame = requestAnimationFrame(spread)
      return
    }
    patience = setTimeout(surface, PATIENCE)
    location.assign(address())
  }
  frame = requestAnimationFrame(spread)
}

import type { QueryClient } from '@tanstack/react-query'
import { reelQuery } from '@/lib/queries'
import { schemeColours } from '@/pond/scheme-colours'
import { WaterRing, WAVES } from '@/pond/water-ring'

/** How long the ring takes to open, in ms. */
const DURATION = 1200

/** How long the water waits for the posters at most, in ms. */
const PATIENCE = 1000

/** How long the pond takes to make room for the posters, in ms. */
const SETTLING_TIME = 150

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/**
 * Lets the page come up from calm water for a visitor who dived into it on samuelming.ch. The script in index.html has
 * noticed that and marked the page, which the styles keep covered until this opens a ring in the water.
 */
export async function arrive(queryClient: QueryClient) {
  const page = document.documentElement
  if (!('arriving' in page.dataset)) return
  const ready = Promise.allSettled([queryClient.ensureQueryData(reelQuery), document.fonts.ready])
  await Promise.race([ready.then(() => wait(SETTLING_TIME)), wait(PATIENCE)])

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) {
    delete page.dataset.arriving
    return
  }
  canvas.ariaHidden = 'true'
  canvas.className = 'dive-water'
  document.body.append(canvas)
  const ring = new WaterRing(context, { x: innerWidth / 2, y: innerHeight / 2 }, schemeColours(canvas))
  ring.draw(-WAVES)
  delete page.dataset.arriving

  let start: number | undefined
  const open = (now: number) => {
    start ??= now
    const share = Math.min(1, (now - start) / DURATION)
    ring.draw(-WAVES + (ring.reach + WAVES) * share)
    if (share < 1) requestAnimationFrame(open)
    else canvas.remove()
  }
  requestAnimationFrame(open)
}

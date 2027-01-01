import type { QueryClient } from '@tanstack/react-query'
import { reelQuery } from '@/lib/queries'
import { movesOfCover } from '@/departure'

/** How long the blocks wait for the posters at most, in ms. */
const PATIENCE = 1000

/** How long the pond takes to make room for the posters, in ms. */
const SETTLING_TIME = 150

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/**
 * Uncovers the page for a visitor who comes from samuelming.ch, where blocks have covered the window. The script in
 * index.html has noticed that and marked the page, so the same blocks are here from the start.
 */
export async function arrive(queryClient: QueryClient) {
  const page = document.documentElement
  if (!('arriving' in page.dataset)) return
  const ready = Promise.allSettled([queryClient.ensureQueryData(reelQuery), document.fonts.ready])
  await Promise.race([ready.then(() => wait(SETTLING_TIME)), wait(PATIENCE)])
  page.dataset.arriving = 'ready'
  await movesOfCover()
  delete page.dataset.arriving
}

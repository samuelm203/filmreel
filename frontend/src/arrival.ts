import type { QueryClient } from '@tanstack/react-query'
import { reelQuery } from '@/lib/queries'
import { settled } from '@/lib/settled'
import { movesOfCover } from '@/departure'

/** How long the blocks wait for the posters at most, in ms. */
const PATIENCE = 1000

/**
 * Uncovers the page for a visitor who comes from samuelming.ch, where blocks have covered the window. The script in
 * index.html has noticed that and marked the page, so the same blocks are here from the start.
 */
export async function arrive(queryClient: QueryClient) {
  const page = document.documentElement
  if (!('arriving' in page.dataset)) return
  // Asked for here already, as nothing on the page has done so yet.
  void queryClient.prefetchQuery(reelQuery)
  await settled(queryClient, PATIENCE)
  page.dataset.arriving = 'ready'
  await movesOfCover()
  delete page.dataset.arriving
}

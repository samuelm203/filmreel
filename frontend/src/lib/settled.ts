import type { QueryClient } from '@tanstack/react-query'

const nextFrame = () => new Promise(requestAnimationFrame)
const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/** Waits until the page has everything it shows, but not longer than the patience in ms. */
export function settled(queryClient: QueryClient, patience: number) {
  let isOver = false
  const isLoading = () =>
    queryClient.getQueryCache().getAll().some(({ state }) => state.status === 'pending' && state.fetchStatus === 'fetching')
  async function whenLoaded() {
    // What has loaded may show something that loads more, so the page has to be quiet for a moment.
    await document.fonts.ready
    for (let quiet = 0; quiet < 3 && !isOver; quiet = isLoading() ? 0 : quiet + 1) await nextFrame()
  }
  return Promise.race([whenLoaded(), wait(patience)]).then(() => {
    isOver = true
  })
}

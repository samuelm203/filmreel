import { currentScheme } from '@/lib/scheme'

/** If samuelming.ch has not come by then, in ms, this page is shown again. */
const PATIENCE = 10_000

/** The start of samuelming.ch. */
export const START = 'https://www.samuelming.ch/'

/** The projects on samuelming.ch. */
export const PROJECTS = `${START}#projects`

type Target = typeof START | typeof PROJECTS

/** Whether this tab came here from samuelming.ch. The script in index.html keeps track of that. */
export const cameFromPortfolio = () => 'fromPortfolio' in document.documentElement.dataset

/** Tells samuelming.ch where the visitor comes from and in which colours. The script in its index.html reads that. */
function address(to: Target) {
  const target = new URL(to)
  const visit = new URLSearchParams({ from: 'filmreel', scheme: currentScheme() })
  // Without it, samuelming.ch shows the projects.
  if (to === START) visit.set('at', 'start')
  target.hash = String(visit)
  return target.href
}

/** Waits for the blocks that cover the window, see .cover in index.css. */
export function movesOfCover() {
  const moves = [...document.querySelectorAll('.cover i')].flatMap((part) => part.getAnimations())
  return Promise.allSettled(moves.map(({ finished }) => finished))
}

/** Goes to samuelming.ch. Blocks cover this page before, and that one starts with the same blocks. */
export async function leave(to: Target) {
  const page = document.documentElement
  if ('leaving' in page.dataset) return
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    page.dataset.leaving = ''
    const uncover = () => {
      clearTimeout(patience)
      removeEventListener('pagehide', uncover)
      delete page.dataset.leaving
    }
    const patience = setTimeout(uncover, PATIENCE)
    // The browser may keep this page and show it again when the visitor goes back.
    addEventListener('pagehide', uncover)
    await movesOfCover()
  }
  location.assign(address(to))
}

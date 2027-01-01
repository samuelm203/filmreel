import { currentScheme } from '@/lib/scheme'

/** The projects on samuelming.ch. */
export const PROJECTS = 'https://www.samuelming.ch/#projects'

/** Whether this tab came here from samuelming.ch. The script in index.html keeps track of that. */
export const cameFromPortfolio = () => 'fromPortfolio' in document.documentElement.dataset

/** Tells samuelming.ch where the visitor comes from and in which colours. The script in its index.html reads that. */
export function addressOfProjects() {
  const target = new URL(PROJECTS)
  target.hash = String(new URLSearchParams({ from: 'filmreel', scheme: currentScheme() }))
  return target.href
}

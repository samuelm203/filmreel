import { cameFromPortfolio, leave, PROJECTS } from '@/departure'

/** Leads back to samuelming.ch, for whoever came from there. */
export function BackToProjects() {
  if (!cameFromPortfolio()) return null

  return (
    <a
      href={PROJECTS}
      onClick={(event) => {
        // These open the page in another tab or window, so this one stays as it is.
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        void leave()
      }}
      className="link-text flex min-h-11 items-center gap-2 underline-offset-4 hover:underline"
    >
      <svg aria-hidden viewBox="0 0 14 12" fill="currentColor" className="h-3 w-3.5 shrink-0">
        <path d="M6 0h3.5L5.3 4.7H14v2.6H5.3L9.5 12H6L0 6z" />
      </svg>
      Back to the projects
    </a>
  )
}

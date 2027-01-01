import { addressOfProjects, cameFromPortfolio, PROJECTS } from '@/departure'

/** Leads back to samuelming.ch, for whoever came from there. */
export function BackToProjects() {
  if (!cameFromPortfolio()) return null

  return (
    <a
      href={PROJECTS}
      onClick={(event) => {
        // Only now it is certain which scheme is picked.
        event.currentTarget.href = addressOfProjects()
      }}
      className="pixel-text flex min-h-11 w-max items-center gap-2 decoration-3 underline-offset-4 hover:underline"
    >
      <svg aria-hidden viewBox="0 0 7 7" shapeRendering="crispEdges" fill="currentColor" className="size-3.5">
        <path d="M3 0h1v1h-1zM2 1h1v1h-1zM1 2h1v1h-1zM0 3h7v1h-7zM1 4h1v1h-1zM2 5h1v1h-1zM3 6h1v1h-1z" />
      </svg>
      Back to the projects
    </a>
  )
}

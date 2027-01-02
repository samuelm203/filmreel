import { Word } from '@/components/Word'
import { cameFromPortfolio, leave, PROJECTS } from '@/departure'
import { useIsOffline } from '@/lib/connection'

/** Leads back to samuelming.ch, for whoever came from there. As a block, a big word fills it. */
export function BackToProjects({ asBlock = false }: { asBlock?: boolean }) {
  const isOffline = useIsOffline()
  if (!cameFromPortfolio() || isOffline) return null

  return (
    <a
      data-block={asBlock || undefined}
      aria-label={asBlock ? 'Back to the projects' : undefined}
      href={PROJECTS}
      onClick={(event) => {
        // These open the page in another tab or window, so this one stays as it is.
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        void leave()
      }}
      className={
        asBlock
          ? 'surface-vivid hover:bg-on-vivid hover:text-vivid flex min-h-[34vw] p-[max(1.1rem,2vw)] focus-visible:outline-offset-[-0.6rem] md:min-h-[13vw]'
          : 'link-text flex min-h-11 items-center gap-2 underline-offset-4 hover:underline'
      }
    >
      {asBlock ? (
        <Word word="back" className="flex-1" />
      ) : (
        <>
          <svg aria-hidden viewBox="0 0 14 12" fill="currentColor" className="h-3 w-3.5 shrink-0">
            <path d="M6 0h3.5L5.3 4.7H14v2.6H5.3L9.5 12H6L0 6z" />
          </svg>
          Back to the projects
        </>
      )}
    </a>
  )
}

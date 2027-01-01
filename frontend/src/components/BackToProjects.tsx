import { PortfolioLink } from '@/components/PortfolioLink'
import { Word } from '@/components/Word'
import { cameFromPortfolio, PROJECTS } from '@/departure'

/** Leads back to samuelming.ch, for whoever came from there. As a block, a big word fills it. */
export function BackToProjects({ asBlock = false }: { asBlock?: boolean }) {
  if (!cameFromPortfolio()) return null

  return (
    <PortfolioLink
      to={PROJECTS}
      data-block={asBlock || undefined}
      aria-label={asBlock ? 'Back to the projects' : undefined}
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
    </PortfolioLink>
  )
}

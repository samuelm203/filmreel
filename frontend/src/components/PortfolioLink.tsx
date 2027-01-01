import type { ComponentProps } from 'react'
import { leave, type PROJECTS, type START } from '@/departure'

type Props = Omit<ComponentProps<'a'>, 'href' | 'onClick'> & { to: typeof START | typeof PROJECTS }

/** Leads to samuelming.ch. Blocks cover this page before, and the scheme goes along. */
export function PortfolioLink({ to, ...props }: Props) {
  return (
    <a
      {...props}
      href={to}
      onClick={(event) => {
        // These open the page in another tab or window, so this one stays as it is.
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        void leave(to)
      }}
    />
  )
}

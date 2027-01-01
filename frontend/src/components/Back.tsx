import { Link } from 'react-router'
import { Word } from '@/components/Word'

/** The way back to the home page. The whole block is the link, and its word fills it. */
export function Back({ label }: { label: string }) {
  return (
    <Link
      to="/"
      data-block
      aria-label={label}
      className="surface-vivid hover:bg-on-vivid hover:text-vivid flex min-h-[34vw] p-[max(1.1rem,2vw)] focus-visible:outline-offset-[-0.6rem] sm:min-h-[16vw]"
    >
      <Word word="back" className="flex-1" />
    </Link>
  )
}
